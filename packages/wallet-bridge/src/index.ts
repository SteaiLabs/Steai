export const VERSION = "0.1.0";
export { createMcpServer } from "./mcp-server.js";
export type { McpDependencies } from "./mcp-server.js";
export { GatewayClient } from "./gateway-client.js";
export type {
  CallOutcome,
  GatewayDependencies,
  ServiceWithLimits,
} from "./gateway-client.js";
export type {
  CallInput,
  GatewayInfo,
  JsonValue,
  SearchInput,
  Service,
} from "./gateway-contracts.js";
