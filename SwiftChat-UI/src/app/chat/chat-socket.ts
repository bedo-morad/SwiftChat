import {inject, Injectable, OnDestroy} from '@angular/core';
import {Client, IMessage} from '@stomp/stompjs';
import {Subject} from 'rxjs';
import SockJS from 'sockjs-client';
import {config} from '../config';
import {KeycloakService} from '../utils/keycloak/keycloak-service';
import {ChatEvent} from './chat-event';

const RETRY_MS = 5000;

/**
 * The live connection to the backend. It reconnects by itself until it is destroyed.
 * Provide it from the component that uses it, so that both end together.
 */
@Injectable()
export class ChatSocket implements OnDestroy {
  private readonly keycloakService = inject(KeycloakService);

  private readonly eventSubject = new Subject<ChatEvent>();
  readonly events = this.eventSubject.asObservable();

  private readonly reconnectedSubject = new Subject<void>();
  /** Connected after a drop or a failed attempt. Events sent in between are lost. */
  readonly reconnected = this.reconnectedSubject.asObservable();

  private userId: string | undefined;
  private mayHaveMissedEvents = false;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;

  private readonly client = new Client({
    webSocketFactory: () => new SockJS(`${config.apiUrl}/ws`),
    reconnectDelay: RETRY_MS,
    beforeConnect: () => this.authenticate(),
    onConnect: () => this.onConnect(),
    // The library reconnects only once the socket is closed.
    onStompError: () => this.client.forceDisconnect(),
    onWebSocketClose: () => this.mayHaveMissedEvents = true,
  });

  /** Does nothing when nobody is logged in. */
  connect(): void {
    this.client.activate();
  }

  /** Tells the other person in the chat that the user is typing. False when not connected. */
  sendTyping(chatId: string): boolean {
    if (!this.client.connected) {
      return false;
    }
    this.client.publish({destination: '/app/typing', body: JSON.stringify({chatId})});
    return true;
  }

  ngOnDestroy(): void {
    clearTimeout(this.retryTimer);
    // Without force, the socket stays open until the server confirms the disconnect.
    void this.client.deactivate({force: true});
  }

  /**
   * Runs before every connection attempt. The backend checks the token only on CONNECT,
   * so an open connection outlives it, but every new connection needs a current one.
   */
  private async authenticate(): Promise<void> {
    this.userId = this.keycloakService.keycloak.tokenParsed?.sub;
    if (!this.userId) {
      void this.client.deactivate();
      return;
    }
    try {
      const token = await this.keycloakService.getValidToken();
      this.client.connectHeaders = {Authorization: `Bearer ${token}`};
    } catch {
      this.retryLater();
    }
  }

  /** The library does not retry when beforeConnect fails, so stop it and start it again. */
  private retryLater(): void {
    if (!this.client.active) {
      return; // Destroyed while the token was being fetched.
    }
    this.mayHaveMissedEvents = true;
    void this.client.deactivate();
    this.retryTimer = setTimeout(() => this.client.activate(), RETRY_MS);
  }

  private onConnect(): void {
    this.client.subscribe(`/user/${this.userId}/chat`, message => this.receive(message));
    if (this.mayHaveMissedEvents) {
      this.mayHaveMissedEvents = false;
      this.reconnectedSubject.next();
    }
  }

  private receive(message: IMessage): void {
    let event: ChatEvent;
    try {
      event = JSON.parse(message.body);
    } catch {
      // The library would log the error, and its text quotes the message.
      console.warn('Ignored a chat event that is not valid JSON');
      return;
    }
    this.eventSubject.next(event);
  }
}
