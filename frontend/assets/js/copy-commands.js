(function () {
  function copyFallback(value) {
    const input = document.createElement('textarea');
    input.value = value;
    input.setAttribute('readonly', '');
    input.style.position = 'fixed';
    input.style.opacity = '0';
    document.body.appendChild(input);
    input.select();
    const copied = document.execCommand('copy');
    input.remove();
    if (!copied) throw new Error('Clipboard unavailable');
  }

  async function copy(value) {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(value);
        return;
      } catch (_) {
        // Some browsers deny clipboard access; use the selection fallback.
      }
    }
    copyFallback(value);
  }

  document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('pre > code').forEach(function (code) {
      const block = code.parentElement;
      const value = code.textContent.trim();
      if (!value || block.querySelector('.copy-command')) return;

      block.classList.add('copyable-code');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'copy-command';
      button.textContent = 'Copiar comandos';
      button.setAttribute('aria-label', 'Copiar este bloco de comandos');
      block.appendChild(button);

      let resetTimer;
      button.addEventListener('click', async function () {
        try {
          await copy(value);
          button.textContent = 'Copiado ✓';
          button.setAttribute('aria-label', 'Comandos copiados');
        } catch (_) {
          button.textContent = 'Não foi possível copiar';
          button.setAttribute('aria-label', 'Não foi possível copiar. Selecione o texto manualmente');
        }
        clearTimeout(resetTimer);
        resetTimer = setTimeout(function () {
          button.textContent = 'Copiar comandos';
          button.setAttribute('aria-label', 'Copiar este bloco de comandos');
        }, 2500);
      });
    });
  });
})();
