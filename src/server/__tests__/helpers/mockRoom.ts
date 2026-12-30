import { vi } from "vitest";

export function createMockConn(id: string) {
  const sent: string[] = [];
  return {
    id,
    sent,
    send: vi.fn((msg: string) => {
      sent.push(msg);
    }),
    close: vi.fn(),
  };
}

export function createMockRoom(id: string, connections: ReturnType<typeof createMockConn>[]) {
  return {
    id,
    getConnections: () => connections,
  };
}

export function parseSent(conn: { sent: string[] }): any[] {
  return conn.sent.map((s) => {
    try {
      return JSON.parse(s);
    } catch {
      return s;
    }
  });
}

export function findMessage(conn: { sent: string[] }, type: string): any | undefined {
  return parseSent(conn).find((m) => m && m.type === type);
}

export function messagesOfType(conn: { sent: string[] }, type: string): any[] {
  return parseSent(conn).filter((message) => message?.type === type);
}
