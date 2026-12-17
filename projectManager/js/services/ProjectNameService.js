/**
 * Loads and caches projectManager/project_names.csv, exposing project names
 * both ways: localized display name → internal name (import matching) and
 * internal name → localized display names (card display).
 */
const ProjectNameService = (() => {
	let rowsPromise = null;

	function _parseRows(csv) {
		const rows = [];
		csv.split(/\r?\n/).slice(1).forEach(line => {
			const columns = [...line.matchAll(/"([^"]*)"/g)].map(match => match[1]);
			if (columns.length !== 4) return;
			rows.push({
				internal: columns[0].toUpperCase(),
				fr: columns[1].trim(),
				es: columns[2].trim(),
				en: columns[3].trim()
			});
		});
		return rows;
	}

	function _loadRows() {
		if (!rowsPromise) {
			rowsPromise = fetch(getResourceURL('projectManager/project_names.csv'))
				.then(response => {
					if (!response.ok) throw new Error(`Unable to load project names: ${response.status}`);
					return response.text();
				})
				.then(_parseRows);
		}
		return rowsPromise;
	}

	function loadNameToInternalMap() {
		return _loadRows().then(rows => {
			const map = new Map();
			rows.forEach(row => {
				map.set(row.fr, row.internal);
				map.set(row.es, row.internal);
				map.set(row.en, row.internal);
			});
			return map;
		});
	}

	function loadDisplayNamesByInternal() {
		return _loadRows().then(rows => {
			const map = new Map();
			rows.forEach(row => {
				map.set(row.internal, { fr: row.fr, es: row.es, en: row.en });
			});
			return map;
		});
	}

	return { loadNameToInternalMap, loadDisplayNamesByInternal };
})();

if (typeof window !== 'undefined') {
	window.ProjectNameService = ProjectNameService;
}
