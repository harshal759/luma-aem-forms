/*
 * Checks the UE / DA mappings (component-definition.json, component-models.json,
 * component-filters.json) against the markup the blocks have AFTER they are decorated.
 *
 * Use: serve this repo with a local server that wraps drafts/*.html in head.html (or `aem up`),
 * open /drafts/ue-mapping-test, wait for the blocks to load, then run `await runMappingCheck()` in
 * the
 * console (the local server adds this file to the page; `await runMappingCheck(true)` also lists
 * the OK lines).
 * It returns one line per finding.
 *
 * What it checks:
 *   1. a definition points to a model that exists
 *   2. every model field has a da selector, and every da selector names a model field
 *   3. every da selector matches an element in the decorated block (selectors are relative to the
 *      block for a standalone block, and to each item for a container: card, accordion item ...)
 *   4. the number of cells in a decorated item against the columns the definition declares, and the
 *      rows a standalone block declares against the rows its selectors use
 *   5. the section filter lists only components that have a definition, and every block definition
 *      is in the section filter
 */
window.runMappingCheck = async (verbose = false) => {
  const get = async (p) => (await fetch(p)).json();
  const [defJson, models, filters] = await Promise.all([
    get('/component-definition.json'),
    get('/component-models.json'),
    get('/component-filters.json'),
  ]);

  // flatten the definitions: { id, model, filter, da, group }
  const defs = [];
  defJson.groups.forEach((g) => g.components.forEach((c) => {
    defs.push({
      id: c.id, title: c.title, model: c.model, filter: c.filter, da: c.plugins?.da, group: g.id,
    });
  }));
  const defById = (id) => defs.find((d) => d.id === id);
  const modelById = (id) => models.find((m) => m.id === id);

  // for an item definition: the container block it sits in (found through the filters)
  const containerOf = (id) => {
    const f = filters.find((x) => x.components?.includes(id) && x.id !== 'main' && x.id !== 'section');
    return f ? defs.find((d) => d.filter === f.id)?.id : undefined;
  };

  // the item elements of a decorated container block
  const itemsOf = (block) => {
    const ul = block.querySelector(':scope > ul');
    if (ul) return [...ul.children];
    return [...block.querySelectorAll(':scope > details, :scope > .tabs-item')]
      .concat([...block.children].filter((c) => !c.matches('details, .tabs-item, .tabs-nav')));
  };

  const out = [];
  const log = (level, id, msg) => { if (verbose || level !== 'OK') out.push(`${level} ${id}: ${msg}`); };

  // 5. filters
  const sectionFilter = filters.find((f) => f.id === 'section')?.components || [];
  sectionFilter.filter((c) => !defById(c)).forEach((c) => log('FAIL', 'section filter', `"${c}" is listed but has no definition`));
  defs.filter((d) => d.group === 'blocks').forEach((d) => {
    if (!containerOf(d.id) && !sectionFilter.includes(d.id)) log('FAIL', d.id, 'block definition is not in the section filter');
  });

  defs.filter((d) => d.group === 'blocks').forEach((d) => {
    // definitions driven by a DA "behaviour" (columns) are not mapped with selectors
    if (d.da?.behaviour) return;

    // 1. model
    const model = d.model ? modelById(d.model) : undefined;
    if (!d.model && modelById(d.id)) log('FAIL', d.id, `a model "${d.id}" exists but the definition has no "model", so it is never used`);
    else if (!d.model && d.da?.fields) log('WARN', d.id, 'definition has no "model", the properties panel stays empty');
    else if (d.model && !model) log('FAIL', d.id, `model "${d.model}" does not exist in component-models.json`);

    // 2. fields against model
    const fields = d.da?.fields || [];
    if (model) {
      const modelNames = model.fields.map((f) => f.name);
      modelNames.filter((n) => /[>:[]/.test(n)).forEach((n) => log('FAIL', d.id, `model field is named like a selector: "${n}"`));
      modelNames.filter((n) => !fields.some((f) => f.name === n) && !/^classes/.test(n) && !/[>:[]/.test(n))
        .forEach((n) => log('FAIL', d.id, `model field "${n}" has no da selector`));
      fields.filter((f) => !modelNames.includes(f.name))
        .forEach((f) => log('FAIL', d.id, `da selector "${f.name}" is not a model field`));
    }

    // 3. selectors against the decorated block
    const containerId = containerOf(d.id);
    const blockClass = containerId || d.id;
    const blocks = [...document.querySelectorAll(`main .${blockClass}`)];
    if (!blocks.length) { log('WARN', d.id, `no .${blockClass} block on this page`); return; }
    const roots = containerId ? blocks.flatMap(itemsOf) : blocks;
    if (!roots.length) { log('FAIL', d.id, `no item elements found inside .${blockClass}`); return; }
    fields.forEach((f) => {
      const hit = roots.filter((r) => { try { return r.querySelector(`:scope > ${f.selector}`); } catch (e) { return false; } });
      if (hit.length === roots.length) log('OK', d.id, `${f.name}  ${f.selector}`);
      else log('FAIL', d.id, `${f.name}  "${f.selector}" matches ${hit.length}/${roots.length} in the decorated markup`);
    });

    // 4. rows: the highest row a selector of a standalone block uses
    if (!containerId && d.da?.rows) {
      const used = Math.max(0, ...fields.map((f) => Number((f.selector.match(/^div:nth-child\((\d+)\)/) || [])[1] || 0)));
      if (used > d.da.rows) log('FAIL', d.id, `selectors use ${used} rows, the definition declares ${d.da.rows}`);
    }

    // 4. cells
    if (d.da?.columns) {
      const max = Math.max(...roots.map((r) => r.children.length));
      if (containerId && max !== d.da.columns) log('INFO', d.id, `decorated item has ${max} children, the definition declares ${d.da.columns} columns`);
    }
  });

  return out.join('\n');
};
