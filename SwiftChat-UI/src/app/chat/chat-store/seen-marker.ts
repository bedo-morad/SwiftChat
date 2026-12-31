import {inject, Signal} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {fromEvent} from 'rxjs';
import {MessageResponse} from '../../services/models/message-response';
import {MessageService} from '../../services/services/message.service';
import {KeycloakService} from '../../utils/keycloak/keycloak-service';

/**
 * Tells the server that messages were seen: when their chat is open and the browser tab
 * is visible. Part of `ChatStore`, which says when there is something new to see.
 * Create it in an injection context, because it injects services and ends with its owner.
 */
export class SeenMarker {
  private readonly messageService = inject(MessageService);
  private readonly keycloakService = inject(KeycloakService);

  /** The chat with messages that the server has not been told about yet. */
  private unseenIn: string | undefined;

  /** @param onSeen called when the server has marked everything that the user received in the open chat */
  constructor(private readonly openChatId: Signal<string | undefined>, private readonly onSeen: () => void) {
    fromEvent(document, 'visibilitychange').pipe(takeUntilDestroyed()).subscribe(() => this.send());
  }

  /** Marks the open chat, as soon as the tab is visible. */
  mark(): void {
    this.unseenIn = this.openChatId();
    this.send();
  }

  /** @param loaded the messages of the open chat as the server has them */
  markIfUnseen(loaded: MessageResponse[]): void {
    if (loaded.some(message => message.state === 'SENT' && message.senderId !== this.keycloakService.userId)) {
      this.mark();
    }
  }

  private send(): void {
    const chatId = this.unseenIn;
    if (!chatId || chatId !== this.openChatId() || document.visibilityState === 'hidden') {
      return;
    }
    this.unseenIn = undefined;
    this.messageService.setMessagesToSeen({chatId}).subscribe({
      next: () => {
        // Otherwise something arrived since that the user has not seen. The next request includes it.
        if (this.openChatId() === chatId && !this.unseenIn) {
          this.onSeen();
        }
      },
      // The user did not ask for this, so no message. `send` runs again when the user comes
      // back to the tab, and when the next message arrives or the chat is opened again.
      error: () => {
        if (this.openChatId() === chatId) {
          this.unseenIn = chatId;
        }
      }
    });
  }
}
