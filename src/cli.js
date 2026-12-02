import { fileURLToPath } from 'node:url';
import { addCard, positions, removeCard, search } from './binder.js';
import { createStore } from './storage.js';

const seedPath = fileURLToPath(new URL('../data/seed.json', import.meta.url));
const databasePath = process.env.BINDER_DB || 'collection.json';
const [command, ...args] = process.argv.slice(2);
const usage = `Befehle:
  node src/cli.js init
  node src/cli.js search <Name oder National-Dex-Nummer>
  node src/cli.js binder <Bindername>
  node src/cli.js add-card <National-Dex-Nummer> <Set> <Kartennummer> [Seite Fach]
  node src/cli.js remove-card <Karten-ID>

Die Datenbank liegt standardmäßig in collection.json. BINDER_DB setzt einen anderen Pfad.`;

function requireArgs(count) {
  if (args.length !== count) throw new Error(`Falsche Anzahl an Argumenten.\n${usage}`);
}

function location(slot) {
  return `Seite ${slot.page}, Steckplatz ${slot.slot}`;
}

async function main() {
  if (!command || command === 'help' || command === '--help') {
    console.log(usage);
    return;
  }
  const store = await createStore(databasePath, '');
  if (command === 'init') {
    requireArgs(0);
    await store.create(seedPath);
    console.log(`Datenbank erstellt: ${databasePath}`);
    return;
  }
  if (!['search', 'binder', 'add-card', 'remove-card'].includes(command)) {
    throw new Error(`Unbekannter Befehl: ${command}\n${usage}`);
  }
  if (command === 'search') {
    requireArgs(1);
    const data = await store.load();
    const matches = search(data, args[0]);
    if (!matches.length) {
      console.log('Kein Pokémon gefunden.');
      return;
    }
    for (const match of matches) {
      console.log(`#${match.dex} ${match.name}: ${match.homeBinder}, ${location(match.slots[0])}`);
      for (const [index, slot] of match.slots.entries()) {
        if (slot.card) console.log(`  Karte ${index + 1}: ${slot.card.set} ${slot.card.number}, ${location(slot)} (ID: ${slot.card.id})`);
      }
      for (const ref of match.placeholders) {
        console.log(`  Platzhalter: ${ref.binder}, ${location(ref)}`);
      }
    }
  } else if (command === 'binder') {
    requireArgs(1);
    const data = await store.load();
    const binder = positions(data).find((item) => item.name.toLocaleLowerCase('de') === args[0].toLocaleLowerCase('de'));
    if (!binder) throw new Error(`Binder "${args[0]}" nicht gefunden.`);
    for (const entry of binder.entries) {
      const suffix = entry.kind === 'placeholder' ? ' [Platzhalter]' : '';
      console.log(`${location(entry.slots[0])}: #${entry.dex} ${entry.name}${suffix}`);
      for (const slot of entry.slots.slice(1)) console.log(`  ${location(slot)}: weitere Karte`);
    }
  } else if (command === 'add-card') {
    if (![3, 5].includes(args.length)) throw new Error(`Falsche Anzahl an Argumenten.\n${usage}`);
    if (!/^\d+$/.test(args[0])) throw new Error('Die National-Dex-Nummer muss eine positive ganze Zahl sein.');
    let position;
    if (args.length === 5) {
      const page = Number(args[3]);
      const slot = Number(args[4]);
      if (!Number.isInteger(page) || page < 1 || page > 40 || !Number.isInteger(slot) || slot < 1 || slot > 9) {
        throw new Error('Seite muss zwischen 1 und 40, Fach zwischen 1 und 9 liegen.');
      }
      position = (page - 1) * 9 + slot;
    }
    const card = await store.mutate((data) => addCard(data, Number(args[0]), args[1], args[2], undefined, position));
    console.log(`Karte hinzugefügt: ${card.id}`);
  } else {
    requireArgs(1);
    const card = await store.mutate((data) => removeCard(data, args[0]));
    console.log(`Karte entfernt: ${card.id}`);
  }
}

main().catch((error) => {
  console.error(`Fehler: ${error.message}`);
  process.exitCode = 1;
});
