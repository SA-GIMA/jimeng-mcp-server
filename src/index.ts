#!/usr/bin/env node

/**
 * Jimeng 4.0 MCP Server
 * 即梦4.0 图像生成 MCP 服务
 *
 * Provides tools for AI image generation via Volcengine Jimeng 4.0 API.
 * Supports text-to-image, image editing, and multi-image composition.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { JimengClient } from "./client.js";

// --- Configuration ---
const ACCESS_KEY_ID = process.env.VOLC_ACCESS_KEY_ID ?? "";
const SECRET_ACCESS_KEY = process.env.VOLC_SECRET_ACCESS_KEY ?? "";

if (!ACCESS_KEY_ID || !SECRET_ACCESS_KEY) {
  console.error(
    "Error: VOLC_ACCESS_KEY_ID and VOLC_SECRET_ACCESS_KEY environment variables are required."
  );
  process.exit(1);
}

const client = new JimengClient({
  accessKeyId: ACCESS_KEY_ID,
  secretAccessKey: SECRET_ACCESS_KEY,
});

// --- MCP Server ---
const server = new McpServer({
  name: "jimeng-mcp-server",
  version: "1.0.0",
});

// --- Tool: Generate Image ---
server.registerTool(
  "jimeng_generate_image",
  {
    title: "Generate Image (Jimeng 4.0)",
    description: `Generate images using Jimeng 4.0 (即梦4.0) AI model.

Supports:
- Text-to-image generation (provide prompt only)
- Image editing (provide prompt + reference image URLs)
- Multi-image composition (provide prompt + multiple image URLs, up to 10)

The model can intelligently determine aspect ratio and output count from the prompt.
Supports Chinese and English prompts. Can output up to 15 images at once.

Args:
  - prompt (string, required): Description of the image to generate. Max 800 chars. Chinese or English.
  - image_urls (string[], optional): Reference image URLs (0-10 images). For image editing / composition.
  - width (number, optional): Output image width. Must be used with height.
  - height (number, optional): Output image height. Must be used with width.
  - size (number, optional): Output image area (width*height). Range: [1048576, 16777216]. Default: 4194304 (2K).
  - scale (float, optional): Text influence strength. 0=image-dominant, 1=text-dominant. Default: 0.5.
  - force_single (boolean, optional): Force single image output. Default: false.

Recommended resolutions:
  - 2K: 2048x2048 (1:1), 2304x1728 (4:3), 2560x1440 (16:9)
  - 4K: 4096x4096 (1:1), 4694x3520 (4:3), 5404x3040 (16:9)

Returns: task_id for querying results.

Examples:
  - "一只在月球上弹吉他的猫" -> text-to-image
  - prompt="背景换成海滩" + image_urls=["https://..."] -> image editing`,
    inputSchema: {
      prompt: z
        .string()
        .min(1)
        .max(800)
        .describe("Image generation prompt. Chinese or English. Max 800 chars."),
      image_urls: z
        .array(z.string().url())
        .max(10)
        .optional()
        .describe("Reference image URLs for editing/composition (0-10 images)"),
      width: z
        .number()
        .int()
        .optional()
        .describe("Output image width. Must pair with height."),
      height: z
        .number()
        .int()
        .optional()
        .describe("Output image height. Must pair with width."),
      size: z
        .number()
        .int()
        .min(1048576)
        .max(16777216)
        .optional()
        .describe("Output image area (width*height). Default 4194304 (2K)."),
      scale: z
        .number()
        .min(0)
        .max(1)
        .optional()
        .describe("Text vs image influence. 0=image, 1=text. Default 0.5."),
      force_single: z
        .boolean()
        .optional()
        .describe("Force single image output. Default false."),
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
  },
  async (params) => {
    try {
      const result = await client.submitTask({
        prompt: params.prompt,
        imageUrls: params.image_urls,
        width: params.width,
        height: params.height,
        size: params.size,
        scale: params.scale,
        forceSingle: params.force_single,
      });

      if (result.code !== 10000 || !result.data) {
        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: `Image generation task submission failed.\nCode: ${result.code}\nMessage: ${result.message}\nRequest ID: ${result.request_id}`,
            },
          ],
        };
      }

      return {
        content: [
          {
            type: "text" as const,
            text: `Image generation task submitted successfully!\n\nTask ID: ${result.data.task_id}\nRequest ID: ${result.request_id}\n\nUse jimeng_query_task with this task_id to check the result.`,
          },
        ],
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        isError: true,
        content: [
          {
            type: "text" as const,
            text: `Error submitting task: ${message}`,
          },
        ],
      };
    }
  }
);

// --- Tool: Query Task ---
server.registerTool(
  "jimeng_query_task",
  {
    title: "Query Image Task (Jimeng 4.0)",
    description: `Query the status and result of a Jimeng 4.0 image generation task.

Use this after calling jimeng_generate_image to get the generated images.
The task may take a few seconds to complete. If status is "in_queue" or "generating",
wait a moment and query again.

Args:
  - task_id (string, required): The task ID returned by jimeng_generate_image.

Returns:
  - status: in_queue | generating | done | not_found | expired
  - image_urls: Array of generated image URLs (when done, valid for 24h)

If status is not "done", try querying again after a short delay.`,
    inputSchema: {
      task_id: z
        .string()
        .min(1)
        .describe("Task ID from jimeng_generate_image"),
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  async (params) => {
    try {
      const result = await client.queryTask(params.task_id);

      if (result.code !== 10000) {
        // Task may still be processing if code != 10000 but also check data
        if (result.data && result.data.status !== "done") {
          return {
            content: [
              {
                type: "text" as const,
                text: `Task status: ${result.data.status}\n\nThe task is still processing. Please wait and query again.`,
              },
            ],
          };
        }
        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: `Query failed.\nCode: ${result.code}\nMessage: ${result.message}\nRequest ID: ${result.request_id}`,
            },
          ],
        };
      }

      if (!result.data) {
        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: `No data returned. Request ID: ${result.request_id}`,
            },
          ],
        };
      }

      const { status, image_urls } = result.data;

      if (status === "done") {
        const urls = image_urls ?? [];
        const urlList = urls.map((u, i) => `  ${i + 1}. ${u}`).join("\n");
        return {
          content: [
            {
              type: "text" as const,
              text: `Task completed! Generated ${urls.length} image(s):\n\n${urlList}\n\nImage URLs are valid for 24 hours.`,
            },
          ],
        };
      }

      if (status === "not_found" || status === "expired") {
        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: `Task ${status}. The task may have expired (12h) or does not exist. Please submit a new task.`,
            },
          ],
        };
      }

      // in_queue or generating
      return {
        content: [
          {
            type: "text" as const,
            text: `Task status: ${status}\n\nThe task is still processing. Please wait a few seconds and query again.`,
          },
        ],
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        isError: true,
        content: [
          {
            type: "text" as const,
            text: `Error querying task: ${message}`,
          },
        ],
      };
    }
  }
);

// --- Tool: Generate and Wait ---
server.registerTool(
  "jimeng_generate_and_wait",
  {
    title: "Generate Image and Wait (Jimeng 4.0)",
    description: `Generate images using Jimeng 4.0 and automatically poll until complete.

This is a convenience tool that combines jimeng_generate_image and jimeng_query_task.
It submits the task and polls for the result, returning image URLs when done.

All parameters are the same as jimeng_generate_image.
Timeout: ~120 seconds. Polling interval: 3 seconds.

Args:
  - prompt (string, required): Image generation prompt (Chinese or English, max 800 chars)
  - image_urls (string[], optional): Reference images for editing (0-10)
  - width/height (number, optional): Output dimensions (must be paired)
  - size (number, optional): Output area. Default 4194304 (2K)
  - scale (float, optional): Text influence 0-1. Default 0.5
  - force_single (boolean, optional): Force single output. Default false

Returns: Generated image URLs (valid 24h) or error message.`,
    inputSchema: {
      prompt: z.string().min(1).max(800).describe("Image generation prompt"),
      image_urls: z
        .array(z.string().url())
        .max(10)
        .optional()
        .describe("Reference image URLs"),
      width: z.number().int().optional().describe("Output width"),
      height: z.number().int().optional().describe("Output height"),
      size: z.number().int().min(1048576).max(16777216).optional().describe("Output area"),
      scale: z.number().min(0).max(1).optional().describe("Text influence 0-1"),
      force_single: z.boolean().optional().describe("Force single output"),
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
  },
  async (params) => {
    try {
      // Step 1: Submit task
      const submitResult = await client.submitTask({
        prompt: params.prompt,
        imageUrls: params.image_urls,
        width: params.width,
        height: params.height,
        size: params.size,
        scale: params.scale,
        forceSingle: params.force_single,
      });

      if (submitResult.code !== 10000 || !submitResult.data) {
        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: `Task submission failed.\nCode: ${submitResult.code}\nMessage: ${submitResult.message}\nRequest ID: ${submitResult.request_id}`,
            },
          ],
        };
      }

      const taskId = submitResult.data.task_id;

      // Step 2: Poll for result
      const maxAttempts = 40; // ~120 seconds
      const pollInterval = 3000; // 3 seconds

      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, pollInterval));

        const queryResult = await client.queryTask(taskId);

        if (queryResult.code === 10000 && queryResult.data) {
          const { status, image_urls } = queryResult.data;

          if (status === "done") {
            const urls = image_urls ?? [];
            const urlList = urls.map((u, i) => `  ${i + 1}. ${u}`).join("\n");
            return {
              content: [
                {
                  type: "text" as const,
                  text: `Image generation complete! Generated ${urls.length} image(s):\n\n${urlList}\n\nImage URLs are valid for 24 hours.`,
                },
              ],
            };
          }

          if (status === "not_found" || status === "expired") {
            return {
              isError: true,
              content: [
                {
                  type: "text" as const,
                  text: `Task ${status}. Request ID: ${queryResult.request_id}`,
                },
              ],
            };
          }

          // Still processing, continue polling
        } else if (queryResult.code !== 10000) {
          // Non-success code but might just be processing
          // Check if it's a real error
          if (
            queryResult.data?.status !== "in_queue" &&
            queryResult.data?.status !== "generating"
          ) {
            return {
              isError: true,
              content: [
                {
                  type: "text" as const,
                  text: `Query error during polling.\nCode: ${queryResult.code}\nMessage: ${queryResult.message}\nRequest ID: ${queryResult.request_id}`,
                },
              ],
            };
          }
        }
      }

      return {
        isError: true,
        content: [
          {
            type: "text" as const,
            text: `Task timed out after ~120 seconds. Task ID: ${taskId}\nYou can still try querying with jimeng_query_task later.`,
          },
        ],
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        isError: true,
        content: [
          {
            type: "text" as const,
            text: `Error: ${message}`,
          },
        ],
      };
    }
  }
);

// --- Start Server ---
async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Jimeng MCP Server running on stdio");
}

main().catch((error) => {
  console.error("Server error:", error);
  process.exit(1);
});
