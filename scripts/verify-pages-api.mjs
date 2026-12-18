const response = await fetch('https://valkyrian-claws.pages.dev/api/health');
if (!response.ok) throw new Error(`La API respondió con HTTP ${response.status}.`);

const result = await response.json();
if (result.status !== 'ok') throw new Error('La API no devolvió el estado esperado.');

console.log('La API de Cloudflare está activa.');
