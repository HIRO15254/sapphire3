import { defineHandler } from "void";
import { getAuth } from "void/auth";
import { handleMcpRequest } from "../src/server/mcp/server";

// MCP（docs/specs/mcp.md）。GET と DELETE（2025 年の版のセッション操作）は置かない（405）。
export const POST = defineHandler((c) => handleMcpRequest(getAuth(c), c.req.raw));
