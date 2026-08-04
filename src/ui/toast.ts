let timer: number | undefined;

export function showToast(message: string): void {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.classList.add('on');
  window.clearTimeout(timer);
  timer = window.setTimeout(() => el!.classList.remove('on'), 3500);
}
