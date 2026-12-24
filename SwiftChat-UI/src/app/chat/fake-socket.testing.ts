/** Stands in for the SockJS socket, so the real STOMP client runs on top of it. */
export class FakeSocket {
  /** Every socket opened since the last reset, oldest first. */
  static readonly opened: FakeSocket[] = [];

  readonly sent: string[] = [];
  readyState = 0;
  onopen?: () => void;
  onclose?: (event: object) => void;
  onmessage?: (event: { data: string }) => void;

  constructor(readonly url: string) {
    FakeSocket.opened.push(this);
  }

  send(frame: string): void {
    this.sent.push(frame);
  }

  /** Reports the close later, as SockJS does. */
  close(): void {
    if (this.readyState < 2) {
      this.readyState = 2;
      setTimeout(() => this.drop());
    }
  }

  /** The connection is lost. */
  drop(): void {
    if (this.readyState < 3) {
      this.readyState = 3;
      this.onclose?.({ code: 1006, reason: '' });
    }
  }

  /** The server accepts the connection. */
  accept(): void {
    this.readyState = 1;
    this.onopen?.();
    this.receive('CONNECTED\nversion:1.2\nheart-beat:0,0\n\n');
  }

  receive(frame: string): void {
    this.onmessage?.({ data: `${frame}\0` });
  }

  /** Delivers a chat event on the first subscription. */
  notify(body: string): void {
    this.receive(`MESSAGE\nsubscription:sub-0\nmessage-id:1\n\n${body}`);
  }
}
