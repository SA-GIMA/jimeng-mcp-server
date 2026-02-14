/**
 * Volcengine Visual API client for Jimeng 4.0
 *
 * Uses node:https instead of fetch for maximum Node.js version compatibility.
 */

import https from "node:https";
import { signRequest } from "./signer.js";

const API_HOST = "visual.volcengineapi.com";
const REGION = "cn-north-1";
const SERVICE = "cv";
const VERSION = "2022-08-31";
const REQUEST_TIMEOUT_MS = 30_000;

interface ApiConfig {
  accessKeyId: string;
  secretAccessKey: string;
}

interface SubmitTaskResponse {
  code: number;
  message: string;
  request_id: string;
  time_elapsed?: string;
  data: {
    task_id: string;
  } | null;
}

interface QueryTaskResponse {
  code: number;
  message: string;
  request_id: string;
  time_elapsed?: string;
  data: {
    binary_data_base64: string[] | null;
    image_urls: string[] | null;
    status: "in_queue" | "generating" | "done" | "not_found" | "expired";
  } | null;
}

/**
 * Make an HTTPS request using node:https (no fetch dependency)
 */
function httpsPost(
  hostname: string,
  path: string,
  headers: Record<string, string>,
  body: string,
  timeoutMs: number
): Promise<{ statusCode: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname,
        port: 443,
        path,
        method: "POST",
        headers: {
          ...headers,
          "Content-Length": Buffer.byteLength(body).toString(),
        },
        timeout: timeoutMs,
      },
      (res) => {
        let data = "";
        res.on("data", (chunk: Buffer) => (data += chunk.toString()));
        res.on("end", () => {
          resolve({ statusCode: res.statusCode ?? 0, body: data });
        });
      }
    );

    req.on("timeout", () => {
      req.destroy();
      reject(
        new Error(
          `请求超时(${timeoutMs / 1000}s)。请确认网络可以访问 ${hostname}。` +
            `该 API 需要中国大陆网络环境。`
        )
      );
    });

    req.on("error", (err: NodeJS.ErrnoException) => {
      let hint = "";
      if (err.code === "ENOTFOUND") {
        hint = " DNS 解析失败，请检查网络连接。";
      } else if (err.code === "ECONNREFUSED") {
        hint = " 连接被拒绝。";
      } else if (err.code === "ETIMEDOUT" || err.code === "ENETUNREACH") {
        hint = " 网络不可达，该 API 可能需要中国大陆网络环境。";
      } else if (err.code === "ECONNRESET") {
        hint = " 连接被重置，可能是网络不稳定。";
      }
      reject(
        new Error(
          `网络错误 (${err.code || "UNKNOWN"}): ${err.message}。${hint}\n` +
            `测试命令: curl -v https://${hostname}/`
        )
      );
    });

    req.write(body);
    req.end();
  });
}

export class JimengClient {
  private config: ApiConfig;

  constructor(config: ApiConfig) {
    this.config = config;
  }

  private async request<T>(
    action: string,
    body: Record<string, unknown>
  ): Promise<T> {
    const path = `/?Action=${action}&Version=${VERSION}`;
    const fullUrl = `https://${API_HOST}${path}`;
    const url = new URL(fullUrl);
    const bodyStr = JSON.stringify(body);

    // Sign the request
    const signedHeaders = signRequest({
      method: "POST",
      url,
      body: bodyStr,
      accessKeyId: this.config.accessKeyId,
      secretAccessKey: this.config.secretAccessKey,
      region: REGION,
      service: SERVICE,
    });

    console.error(`[jimeng] POST ${fullUrl}`);
    console.error(`[jimeng] Body: ${bodyStr.slice(0, 200)}...`);

    const response = await httpsPost(
      API_HOST,
      path,
      signedHeaders,
      bodyStr,
      REQUEST_TIMEOUT_MS
    );

    console.error(
      `[jimeng] Response status: ${response.statusCode}, body: ${response.body.slice(0, 300)}`
    );

    let result: T;
    try {
      result = JSON.parse(response.body) as T;
    } catch {
      throw new Error(
        `API 返回了非 JSON 响应 (HTTP ${response.statusCode}): ${response.body.slice(0, 200)}`
      );
    }

    return result;
  }

  async submitTask(params: {
    prompt: string;
    imageUrls?: string[];
    width?: number;
    height?: number;
    size?: number;
    scale?: number;
    forceSingle?: boolean;
    minRatio?: number;
    maxRatio?: number;
  }): Promise<SubmitTaskResponse> {
    const body: Record<string, unknown> = {
      req_key: "jimeng_t2i_v40",
      prompt: params.prompt,
    };

    if (params.imageUrls && params.imageUrls.length > 0) {
      body.image_urls = params.imageUrls;
    }
    if (params.width !== undefined && params.height !== undefined) {
      body.width = params.width;
      body.height = params.height;
    } else if (params.size !== undefined) {
      body.size = params.size;
    }
    if (params.scale !== undefined) body.scale = params.scale;
    if (params.forceSingle !== undefined) body.force_single = params.forceSingle;
    if (params.minRatio !== undefined) body.min_ratio = params.minRatio;
    if (params.maxRatio !== undefined) body.max_ratio = params.maxRatio;

    return this.request<SubmitTaskResponse>("CVSync2AsyncSubmitTask", body);
  }

  async queryTask(
    taskId: string,
    returnUrl: boolean = true
  ): Promise<QueryTaskResponse> {
    const reqJson: Record<string, unknown> = {
      return_url: returnUrl,
    };

    const body: Record<string, unknown> = {
      req_key: "jimeng_t2i_v40",
      task_id: taskId,
      req_json: JSON.stringify(reqJson),
    };

    return this.request<QueryTaskResponse>("CVSync2AsyncGetResult", body);
  }
}
