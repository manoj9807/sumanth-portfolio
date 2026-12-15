/** Below this scroll progress the visitor counts as still at the top. */
export const START_CUE_UNTIL = 0.015;

export interface CueInput {
  /** The intro is over (or was skipped). */
  started: boolean;
  progress: number;
  /** The grove has grown and is waiting for a cut. */
  grove: boolean;
  /** A stalk has been cut at least once this visit. */
  everCut: boolean;
}

export function cueState(s: CueInput): { start: boolean; grove: boolean } {
  return { start: s.started && s.progress < START_CUE_UNTIL, grove: s.grove && !s.everCut };
}

export interface Cues {
  update(s: CueInput): void;
}

/** Two quiet prompts at the foot of the screen: how to start the film, and how to cut a bamboo. */
export function mountCues(root: HTMLElement, touch: boolean): Cues {
  const make = (id: string, text: string) => {
    const el = document.createElement('p');
    el.className = 'cue';
    el.dataset.cue = id;
    el.dataset.visible = 'false';
    const label = document.createElement('span');
    label.textContent = text;
    el.append(label);
    root.append(el);
    return el;
  };
  const start = make('start', touch ? 'Swipe up to begin' : 'Scroll to begin');
  start.append(Object.assign(document.createElement('span'), { className: 'cue-line', ariaHidden: 'true' }));
  const grove = make('grove', touch ? 'Tap a bamboo to cut it' : 'Click a bamboo to cut it');
  return {
    update(s) {
      const v = cueState(s);
      start.dataset.visible = String(v.start);
      grove.dataset.visible = String(v.grove);
    },
  };
}
