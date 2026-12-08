// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";

/// @title Heist Gold
/// @notice The loot of Heist City as an ERC-7984 confidential token: whole gold bars, balances encrypted onchain.
///         Only the game mints, and only for a getaway; players can then hold or send their bars confidentially.
contract HeistGold is ERC7984, ZamaEthereumConfig {
    /// @notice The account that deployed this token and may bind it to the game, once.
    address public immutable deployer;
    /// @notice The HeistCity contract, the only minter.
    address public game;

    event Bound(address indexed game);

    error NotDeployer();
    error AlreadyBound();
    error NotGame();

    constructor() ERC7984("Heist City Gold", "HGOLD", "") {
        deployer = msg.sender;
    }

    /// @notice Make `game` the only minter. Called once, right after HeistCity is deployed.
    function bind(address game_) external {
        if (msg.sender != deployer) revert NotDeployer();
        if (game != address(0)) revert AlreadyBound();
        game = game_;
        emit Bound(game_);
    }

    /// @notice Gold bars are whole: no decimals.
    function decimals() public pure override returns (uint8) {
        return 0;
    }

    /// @notice Mint an encrypted amount, which may be zero: a lost heist mints zero through the same path, so neither
    ///         the amount nor the gas tells how much was carried off.
    /// @dev The game passes the amount with FHE.allowTransient(amount, address(this)).
    function mint(address to, euint64 amount) external returns (euint64 minted) {
        if (msg.sender != game) revert NotGame();
        minted = _mint(to, amount);
        FHE.allowTransient(minted, msg.sender);
    }
}
