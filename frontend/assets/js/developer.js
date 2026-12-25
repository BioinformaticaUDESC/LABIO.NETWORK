document.addEventListener("DOMContentLoaded", () => {
  const search = document.querySelector("[data-dev-search]");
  const sideLinks = [...document.querySelectorAll("[data-doc-link]")];
  const tocLinks = [...document.querySelectorAll(".dev-toc nav a")];
  const sections = [...document.querySelectorAll("[data-doc-section]")];

  document.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      search?.focus();
    }
  });

  search?.addEventListener("input", () => {
    const query = search.value.trim().toLocaleLowerCase("pt-BR");
    sideLinks.forEach((link) => {
      link.hidden = Boolean(query) && !link.textContent.toLocaleLowerCase("pt-BR").includes(query);
    });
  });

  search?.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    const firstMatch = sideLinks.find((link) => !link.hidden);
    if (firstMatch) window.location.hash = firstMatch.hash;
  });

  const setActive = (id) => {
    [...sideLinks, ...tocLinks].forEach((link) => link.classList.toggle("active", link.hash === `#${id}`));
  };

  const observer = new IntersectionObserver((entries) => {
    const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
    if (visible[0]) setActive(visible[0].target.id);
  }, { rootMargin: "-25% 0px -65% 0px", threshold: 0 });

  sections.forEach((section) => observer.observe(section));

  document.querySelector("[data-copy-code]")?.addEventListener("click", async (event) => {
    const code = document.querySelector(".dev-code code")?.innerText || "";
    try {
      await navigator.clipboard.writeText(code);
      event.currentTarget.textContent = "Copiado";
      setTimeout(() => { event.currentTarget.textContent = "Copiar"; }, 1600);
    } catch (_) {
      event.currentTarget.textContent = "Selecione o código";
    }
  });
});
