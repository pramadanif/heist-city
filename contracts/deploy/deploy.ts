import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { deployer } = await hre.getNamedAccounts();
  const { deploy, execute, read } = hre.deployments;
  const gold = await deploy("HeistGold", { from: deployer, log: true });
  const city = await deploy("HeistCity", { from: deployer, args: [gold.address], log: true });
  if ((await read("HeistGold", "game")) === "0x0000000000000000000000000000000000000000") {
    await execute("HeistGold", { from: deployer, log: true }, "bind", city.address);
  }
  console.log(`HeistGold: ${gold.address}\nHeistCity: ${city.address}`);
};
export default func;
func.id = "deploy_heistCity_v3"; // id required to prevent reexecution
func.tags = ["HeistCity"];
