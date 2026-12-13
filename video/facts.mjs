// This take's round, as the EDL's {{facts}}: the player, where the gold and the roadblocks really were (from
// heist:verify, which checks the KMS signatures on Sepolia; read-only), the safe code and the route, in words.
//   node facts.mjs <take>   → work/<take>/facts.json
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { JsonRpcProvider } from '../contracts/node_modules/ethers/lib.esm/index.js';

const take = process.argv[2] ?? 'take4.noindex', root = join('work', take);
const round = JSON.parse(readFileSync(join(root, 'round.json'), 'utf8'));
const rpc = new JsonRpcProvider('https://ethereum-sepolia-rpc.publicnode.com', 11155111, { staticNetwork: true });
const startTx = round.txs.find(t => t.startsWith('startSolo')).split(' ').at(-1);
const player = (await rpc.getTransaction(startTx)).from;

const out = execFileSync('npx', ['hardhat', '--network', 'sepolia', 'heist:verify', '--player', player], { cwd: '../contracts', encoding: 'utf8' });
console.log(out);
const route = /route ([\d →]+)/.exec(out)[1].split(' → ').map(Number);
const roadblocks = /roadblocks ([^\n]+)/.exec(out)[1].split(', ').filter(x => x !== '–').map(Number);
const kmsCount = +/KMS signed all (\d+)/.exec(out)[1];

const { VAULTS, EXITS } = await import('../frontend/src/game/world.ts').catch(() => ({}));
const VAULT = VAULTS?.map(v => v.name) ?? ['Cipher Bank', 'Grand Casino', 'Mirage Jewelers', 'Old Clock Antiques', 'Opaque Gallery', 'Riverside Hotel', 'Secret Perfumery', 'Museum of Keys'];
const EXIT_NAME = { 0: 'North Station', 31: 'Ring Road', 58: 'Metro', 32: 'Bridge' };
const cell = k => `${'ABCDEFGH'[k % 8]}${Math.floor(k / 8) + 1}`;
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const tries = Object.values(round.tries)[0] ?? [];
const code = tries.find(x => x.exact === 3)?.guess ?? [];
const words = code.map(d => WORDS[d]).join(', ');
const hit = route.find(c => roadblocks.includes(c));
const facts = {
  player: `${player.slice(0, 6)}…${player.slice(-4)}`,
  playerFull: player,
  goldName: VAULT[round.gold],
  safeId: /trySafe\((\w+)/.exec(round.txs.find(t => t.startsWith('trySafe')) ?? '')?.[1] ?? '',
  safeCode: code.join(' '),
  safeCodeWords: words[0]?.toUpperCase() + words.slice(1),
  tries: String(tries.length),
  roadblocks: roadblocks.map(cell).join('  '),
  routeCells: route.length > 5 ? `${route.slice(0, 3).map(cell).join(' → ')} → … → ${cell(route.at(-1))}` : route.map(cell).join(' → '),
  exitName: EXIT_NAME[route.at(-1)] ?? '',
  kmsCount: String(kmsCount),
  outcomeWord: round.outcome === 'escape' ? 'ESCAPED' : 'CAUGHT',
  outcomeLine: round.outcome === 'escape'
    ? `Your route misses all ${roadblocks.length} roadblocks: a clean getaway.`
    : `A roadblock at ${cell(hit ?? route[0])} ends it.`,
  haul: String(round.haul ?? 0),
};
// the scans and the tip, for the "the police see / only you see" callouts and the lines over them
const EXITS_BY_INDEX = ['North Station', 'Ring Road', 'Metro', 'Bridge'];
const sc = round.pings.map(p => ({ cell: `${'ABCDEFGH'[p.c]}${p.r + 1}`, res: p.result }));
const word = r => (r === 'NEAR' ? 'Near' : 'Far');
sc.forEach((x, i) => { facts[`scan${i + 1}Cell`] = x.cell; facts[`scan${i + 1}Result`] = x.res; });
if (sc[0]) facts.scan1Words = sc[0].res === 'NEAR' ? 'gold within 3 blocks' : 'gold 4+ blocks away';
if (sc[1]) facts.scan2Line = `${word(sc[1].res)}.`;
if (sc.length) { const l = sc.at(-1); facts.lastScanLine = `${word(l.res)}${sc.slice(0, -1).some(x => x.res === l.res) ? ' again' : ''}: one target left.`; }
const kid = round.intel.find(i => i.kind === 'kid');
if (kid) facts.pipAnswer = kid.answer ? `A roadblock at ${EXITS_BY_INDEX[kid.exit]}` : `NO roadblock at ${EXITS_BY_INDEX[kid.exit]}`;
const bar = round.intel.find(i => i.kind === 'bartender');
if (bar) facts.margotAnswer = bar.answer ? 'The gold is on the east side' : 'The gold is on the west side';
// one real scan, as the police receive it: the calldata, split into what it is
const scanTx = round.txs.find(t => t.startsWith('scan')).split(' ').at(-1);
const data = (await rpc.getTransaction(scanTx)).data;
facts.scanTx = scanTx;
facts.scanBytes = String((data.length - 2) / 2);
facts.scanSelector = data.slice(0, 10);
facts.scanHandle = '0x' + data.slice(10, 74);
facts.scanProofBytes = String(parseInt(data.slice(138, 202), 16));
facts.scanProof = '0x' + data.slice(202, 202 + 96);
// the HeistGold payout as the chain records it: an ERC-7984 ConfidentialTransfer whose amount is a ciphertext handle
const resolveTx = round.txs.find(t => t.startsWith('resolve')).split(' ').at(-1);
const mint = (await rpc.getTransactionReceipt(resolveTx)).logs.find(l => l.address.toLowerCase() === '0x7d5cb1fc5bdd3afa636d07a3d89d0f86e261b7fb');
facts.resolveTx = resolveTx;
facts.mintHandle = mint?.topics[3] ?? '';
facts.mintTo = mint ? '0x' + mint.topics[2].slice(26) : '';
facts.roadblockList = roadblocks;
facts.routeList = route;
facts.gold = round.gold;
writeFileSync(join(root, 'facts.json'), JSON.stringify(facts, null, 1));
console.log(facts);
