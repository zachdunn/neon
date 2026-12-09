import type { Tube } from '@neon-signs/sign';

type Layer = { id: string; label: string; color: string; children: Map<string, Layer> };
export const groupLabel = (t: Tube, id: string) =>
  t.textGroup?.id === id ? t.textGroup.label : 'Group';

function layerTree(tubes: Tube[]) {
  const roots = new Map<string, Layer>();
  for (const t of tubes) {
    let siblings = roots;
    for (const id of (t.groups ?? []).slice().reverse()) {
      if (!siblings.has(id))
        siblings.set(id, { id, label: groupLabel(t, id), color: t.color, children: new Map() });
      siblings = siblings.get(id)!.children;
    }
    const id = t.groupId ?? t.id;
    if (!siblings.has(id))
      siblings.set(id, { id, label: t.name, color: t.color, children: new Map() });
  }
  return roots;
}

export function renderLayers(
  panel: HTMLElement,
  tubes: Tube[],
  selected: Set<string>,
  select: (id: string, shift: boolean) => void,
  ungroup: (id: string) => void,
) {
  const expanded = new Set(
    Array.from(
      panel.querySelectorAll<HTMLElement>('[aria-expanded="true"]'),
      (b) => b.dataset.group,
    ),
  );
  function list(layers: Map<string, Layer>, nested: boolean) {
    const ul = document.createElement('ul');
    for (const layer of layers.values()) {
      const li = document.createElement('li'),
        row = document.createElement('div');
      const name = document.createElement(nested ? 'span' : 'button');
      name.className = 'layer-name';
      name.textContent = layer.label;
      name.style.color = layer.color;
      if (name instanceof HTMLButtonElement) {
        name.setAttribute('aria-pressed', String(selected.has(layer.id)));
        name.onclick = (e) => select(layer.id, e.shiftKey || e.metaKey || e.ctrlKey);
      }
      row.append(name);
      li.append(row);
      if (layer.children.size) {
        const childList = list(layer.children, true);
        const toggle = document.createElement('button');
        toggle.className = 'layer-toggle';
        toggle.dataset.group = layer.id;
        toggle.setAttribute('aria-label', 'Members of ' + layer.label);
        const show = (open: boolean) => {
          childList.hidden = !open;
          toggle.setAttribute('aria-expanded', String(open));
        };
        show(expanded.has(layer.id));
        toggle.onclick = () => show(Boolean(childList.hidden));
        row.prepend(toggle);
        const release = document.createElement('button');
        release.className = 'layer-ungroup';
        release.textContent = 'Ungroup';
        release.setAttribute('aria-label', 'Ungroup ' + layer.label);
        release.onclick = () => ungroup(layer.id);
        row.append(release);
        li.append(childList);
      }
      ul.append(li);
    }
    return ul;
  }
  panel.replaceChildren(list(layerTree(tubes), false));
}
