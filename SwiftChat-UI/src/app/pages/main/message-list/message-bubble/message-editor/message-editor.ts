import {afterNextRender, Component, ElementRef, input, linkedSignal, output, viewChild} from '@angular/core';

/** What a message shows instead of its text while the user edits it. */
@Component({
  selector: 'app-message-editor',
  templateUrl: './message-editor.html',
  styleUrl: './message-editor.scss',
})
export class MessageEditor {
  /** The text of the message as it is now. */
  readonly text = input.required<string>();
  /** The new text is on its way to the server. */
  readonly saving = input(false);

  /** The new text. Never blank, and never the same as before. */
  readonly saved = output<string>();
  readonly cancelled = output();

  private readonly textBox = viewChild.required<ElementRef<HTMLTextAreaElement>>('textBox');
  protected readonly draft = linkedSignal(() => this.text());

  constructor() {
    afterNextRender(() => {
      const textBox = this.textBox().nativeElement;
      textBox.focus({preventScroll: true});
      textBox.select();
    });
  }

  protected handleKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      this.cancelled.emit();
    } else if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.save();
    }
  }

  protected save(): void {
    if (this.saving() || !this.draft().trim()) {
      return;
    }
    if (this.draft() === this.text()) {
      this.cancelled.emit();
    } else {
      this.saved.emit(this.draft());
    }
  }
}
