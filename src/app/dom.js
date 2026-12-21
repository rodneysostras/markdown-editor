let root = document;

export function setRoot(el) {
  root = el;
}

export function getRoot() {
  return root;
}

export function byId(id) {
  const el = root.querySelector(`#${id}`);
  if (!el) throw new Error(`Elemento #${id} não encontrado`);
  return el;
}
