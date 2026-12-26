import { Subject } from 'rxjs';

import { MessageResponse } from '../../services/models/message-response';
import { closePage, MainPage, openPage, textOf } from './main.testing';
import { mine, myImage, theirImage } from './test-data.testing';

vi.mock('sockjs-client', () => ({ default: vi.fn() }));

describe('Main page: image viewer', () => {
  let page: MainPage;

  beforeEach(async () => {
    page = await openPage({ messages: { 'chat-1': [mine(11, 'mine'), theirImage(41), myImage(42), theirImage(43)] } });
    await page.openChat('Ada Lovelace');
    for (const id of [41, 42, 43]) {
      await page.imageLoads(id);
    }
  });

  afterEach(() => closePage(page));

  const viewer = () => page.find<HTMLDialogElement>('dialog.viewer');
  const inViewer = (selector: string) => textOf(viewer()!.querySelector(selector));
  const imageButton = (id: number) => page.message(id).querySelector<HTMLButtonElement>('.message-image-button');

  async function openImage(id: number): Promise<void> {
    imageButton(id)!.focus();
    await page.click(imageButton(id)!);
  }

  async function receiveImage(id: number): Promise<void> {
    await page.receive({ type: 'IMAGE', messageType: 'IMAGE', chatId: 'chat-1', messageId: id, media: btoa(`image ${id}`) });
  }

  it('gives only messages with an image the image layout', () => {
    const isMedia = (id: number) => page.message(id).querySelector('.has-media') !== null;
    expect([41, 42, 11].map(isMedia)).toEqual([true, true, false]);
  });

  it('names the images after their sender and time', () => {
    expect(imageButton(41)!.getAttribute('aria-label')).toBe('Open image from Ada Lovelace, 1 Jan 2026, 10:00');
    expect(imageButton(42)!.getAttribute('aria-label')).toBe('Open your image, 1 Jan 2026, 10:00');
  });

  it('opens received and own images with the right sender', async () => {
    await openImage(41);
    expect(viewer()!.open).toBe(true);
    expect(inViewer('.viewer-sender')).toBe('Ada Lovelace');
    expect(inViewer('.viewer-counter')).toBe('1 of 3');
    await page.click('Close image viewer');

    await openImage(42);
    expect(inViewer('.viewer-sender')).toBe('You');
    expect(inViewer('.viewer-counter')).toBe('2 of 3');
  });

  it('moves the focus to the close button and back to the image that opened it', async () => {
    await openImage(42);
    expect(document.activeElement).toBe(page.button('Close image viewer'));
    await page.click('Close image viewer');
    await page.settle(10);
    expect(viewer()).toBeNull();
    expect(document.activeElement).toBe(imageButton(42));
  });

  it('does not make a failed image clickable, and skips it', async () => {
    const fail = (id: number) => page.message(id).querySelector('img')!.dispatchEvent(new Event('error'));
    await receiveImage(44);
    fail(44);
    await page.settle();
    expect(imageButton(44)).toBeNull();
    expect(page.message(44).querySelector('img')!.alt).toBe('Shared attachment');

    await openImage(43);
    expect(inViewer('.viewer-counter')).toBe('3 of 3');
    expect(page.findButton('Next image')).toBeUndefined();
  });

  it('does not count or open an image before it has loaded', async () => {
    await receiveImage(44);
    await openImage(44);
    expect(viewer()).toBeNull();
    await openImage(43);
    expect(inViewer('.viewer-counter')).toBe('3 of 3');

    await page.imageLoads(44);
    expect(inViewer('.viewer-counter')).toBe('3 of 4');
    expect(page.findButton('Next image')).toBeDefined();
  });

  it('still opens images after the same chat is selected again', async () => {
    await page.openChat('Ada Lovelace');
    await openImage(41);
    expect(inViewer('.viewer-counter')).toBe('1 of 3');
  });

  it('closes when the open image is deleted, and focuses the conversation', async () => {
    await openImage(42);
    await page.receive({ type: 'DELETED', chatId: 'chat-1', messageId: 42 });
    await page.settle(10);
    expect(viewer()).toBeNull();
    expect(document.activeElement).toBe(page.get('.message-stream'));
  });

  it('stays on the open image when another one is deleted or the messages are seen', async () => {
    await openImage(42);
    await page.receive({ type: 'DELETED', chatId: 'chat-1', messageId: 41 });
    await page.receive({ type: 'SEEN', chatId: 'chat-1' });
    expect(inViewer('.viewer-sender')).toBe('You');
    expect(inViewer('.viewer-counter')).toBe('1 of 2');
  });

  it('closes when another chat is opened, before its messages arrive', async () => {
    const answer = new Subject<MessageResponse[]>();
    page.messageApi.getMessagesByChatId.mockReturnValueOnce(answer);
    await openImage(41);
    await page.openChat('Alan Turing');
    expect(viewer()).toBeNull();
    expect(page.messages).toEqual([]);

    answer.next([theirImage(51)]);
    await page.settle();
    expect(imageButton(51)!.getAttribute('aria-label')).toContain('Alan Turing');
  });

  it('does not open again while Enter is still held after closing', async () => {
    expect((await page.press('Enter', imageButton(41)!, { repeat: true })).defaultPrevented).toBe(true);
    expect((await page.press('Enter', imageButton(41)!)).defaultPrevented).toBe(false);
  });

  it('does not render the conversation again while the pointer hovers or pans', async () => {
    await openImage(41);
    const stage = viewer()!.querySelector('.viewer-stage')!;
    const move = async (type: string, x: number, buttons: number) => {
      stage.dispatchEvent(new PointerEvent(type, {
        bubbles: true, pointerType: 'mouse', button: 0, buttons, clientX: x, clientY: 100,
      }));
      await page.settle(20);
    };
    // Rendering a message compares its sender with the user.
    const rendered = vi.spyOn(page.keycloak, 'userId', 'get');

    // Typing renders the page without adding a message, so this sees the messages render again.
    await page.receive({ type: 'TYPING', chatId: 'chat-1' });
    expect(rendered).toHaveBeenCalled(); // Otherwise the rest proves nothing.
    rendered.mockClear();

    await move('pointermove', 100, 0);
    expect(rendered).not.toHaveBeenCalled();
    await move('pointerdown', 100, 1);
    rendered.mockClear();
    await move('pointermove', 150, 1);
    await move('pointermove', 180, 1);
    expect(stage.classList).toContain('dragging');
    expect(rendered).not.toHaveBeenCalled();
  });

  it('keeps Escape away from an open message editor', async () => {
    await page.choose('Edit', 'mine');
    await openImage(41);
    await page.press('Escape');
    expect(page.editor.value).toBe('mine');
  });
});
