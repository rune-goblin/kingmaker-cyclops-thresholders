import { mount, unmount } from 'svelte';
import { MODULE_ID } from '../constants';
import { type Way, colophonArt, colophonSealedArt } from '../colophon';
import ColophonHero from './ColophonHero.svelte';

let open: { way: Way; component: ReturnType<typeof mount> } | null = null;

function close(): void {
  if (!open) return;
  const { component } = open;
  open = null;
  void unmount(component, { outro: true });
}

/**
 * Show a Colophon page across the whole screen; with `reveal`, its crawling ink fades away first. Several
 * Codex windows can see the same reveal, so a page already showing is not shown twice.
 */
export function showColophonHero(way: Way, reveal: boolean): void {
  if (open?.way === way) return;
  close();
  const t = (key: string) => game.i18n.localize(`${MODULE_ID}.codex.colophon.${key}`);
  const component = mount(ColophonHero, {
    target: document.body,
    props: {
      art: colophonArt(way),
      sealedArt: colophonSealedArt(way),
      name: t(`ways.${way}.name`),
      text: t(`ways.${way}.text`),
      closeLabel: t('close'),
      reveal,
      onclose: close,
    },
  });
  open = { way, component };
}
