// Copy the Sepolia deployment (address + ABI) into the frontend: node scripts/export-frontend.cjs
const fs = require("fs");
const path = require("path");
const d = JSON.parse(fs.readFileSync(path.join(__dirname, "../deployments/sepolia/HeistCity.json"), "utf8"));
const out = { chainId: 11155111, address: d.address, deployBlock: d.receipt.blockNumber, abi: d.abi };
const file = path.join(__dirname, "../../frontend/src/web3/deployment.json");
fs.writeFileSync(file, JSON.stringify(out, null, 1) + "\n");
console.log(`wrote ${path.relative(process.cwd(), file)}: HeistCity ${d.address}`);
