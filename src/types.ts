export interface Client {
  id: string;
  name: string;
  folder: string;
  write: boolean;
  commands: string[];
}
export interface Tool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}
export interface Api {
  pair(name: string): Promise<string>;
  authenticate(token: string): Client | undefined;
  tools: Tool[];
  call(client: Client, name: string, args: Record<string, unknown>): Promise<unknown>;
}
