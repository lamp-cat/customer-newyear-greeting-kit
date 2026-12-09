// Shared by the offline reader and the customer delivery tool.
(() => {
  const key = value => String(value ?? "").normalize("NFKC").replace(/\s+/gu, "").toLowerCase();
  function match(name, library, example = false) {
    const target = key(name);
    if (!target) return {state:"missing"};
    const choices = library.filter(b => b && (!b.exampleOnly || example)
      && [b.name, ...(Array.isArray(b.aliases) ? b.aliases : [])].some(n => key(n) === target));
    if (choices.length !== 1) return {state:choices.length ? "ambiguous" : "missing"};
    return {state:"matched", brand:choices[0]};
  }
  if (typeof module === "object" && module.exports) module.exports = {match};
  else window.ValleyBrand = {match};
})();
