import { mount } from 'svelte';
import PageCounter from './PageCounter.svelte';

/** Every client keeps the counter mounted; it draws only while the GM shows it. */
export function mountPageCounter(): void {
  Hooks.once('ready', () => {
    const target = document.createElement('div');
    target.id = 'kct-page-counter-root';
    document.body.append(target);
    mount(PageCounter, { target });
  });
}
