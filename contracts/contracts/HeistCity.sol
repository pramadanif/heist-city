// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint8, euint64, externalEuint8} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {HeistGold} from "./HeistGold.sol";

/// @title Heist City
/// @notice A solo heist on an 8x8 quarter of Paris. The city hides the gold in one of eight targets, the police hide
///         their roadblocks, each target's safe hides a 3-digit code, and the player hides the plan. Every secret is an
///         FHE ciphertext: the player learns only what their own scans, tips and safe guesses reveal, decrypted for
///         them alone. Every action is a public transaction, so the police react to it by sealing one more roadblock:
///         they see that you acted, never what you learned. When the plan is in, the outcome is computed on
///         ciphertext, then every secret is made publicly decryptable and `finalize` checks the KMS signatures.
///         A getaway pays a secret haul of gold bars in HeistGold, an ERC-7984 confidential token: everyone learns
///         that you got away, nobody but you learns how much you carried off.
/// @dev The rules mirror `frontend/src/game/logic.ts`, `lock.ts` and `web3/heistClient.ts` so the browser can
///      re-verify a finished round. Cells are numbered row * 8 + column.
contract HeistCity is ZamaEthereumConfig {
    // ---------------------------------------------------------------- rules

    uint8 public constant TARGETS = 8;
    uint8 public constant START_ROADBLOCKS = 3;
    /// @notice Roadblocks stop growing here, which keeps the route check inside the per-transaction HCU budget.
    uint8 public constant MAX_ROADBLOCKS = 16;
    uint8 public constant MAX_SCANS = 3;
    uint8 public constant MAX_TIPS = 2;
    uint8 public constant NEAR_BLOCKS = 3;
    uint8 public constant LOCK_DIGITS = 3;
    uint8 public constant LOCK_SYMBOLS = 8;
    uint8 public constant LOCK_TRIES = 7;
    uint8 public constant ALARM_ROADBLOCKS = 2;
    uint8 public constant MAX_ROUTE = 8;
    uint8 public constant MAX_SIGHTINGS = 5;
    uint32 public constant SIGHTING_COOLDOWN = 15;
    uint32 public constant ROUND_TIME = 30 minutes;
    /// @notice Route padding: hides how long the route is.
    uint8 public constant PAD = 255;
    /// @notice A roadblock slot that blocks nothing (an alarm that did not go off).
    uint8 public constant NO_ROADBLOCK = 254;
    /// @notice The board is 8 by 8: cells 0..63, numbered row * 8 + column.
    uint8 public constant BOARD_CELLS = 64;
    /// @notice Cells below this are the north half (rows 1 to 4), what Didier the cabbie is asked about.
    uint8 public constant NORTH_HALF = 32;
    uint8 public constant EXITS = 4;
    /// @notice caughtAt when the route never met a roadblock.
    uint8 public constant NOT_CAUGHT = 255;
    /// @notice caughtAt when the route broke the rules (it counts as caught).
    uint8 public constant ILLEGAL_ROUTE = 254;
    /// @notice A haul is HAUL_MIN + randEuint64(HAUL_SPREAD) gold bars: 16 to 79, never revealed.
    uint64 public constant HAUL_MIN = 16;
    uint64 public constant HAUL_SPREAD = 64;

    /// @notice The loot token. Only this contract can mint it.
    HeistGold public immutable loot;

    enum Phase {
        None,
        Active,
        Committed,
        Resolved,
        Finalized
    }

    struct Round {
        Phase phase;
        uint32 startedAt;
        uint32 lastSighting;
        uint8 scans;
        uint8 tips;
        uint8 sightings;
        uint8 askedMask; // informants already asked, one bit per kind
        euint8 gold; // target index 0..7
        euint8 goldRow;
        euint8 goldCol;
        euint8[] roadblocks;
        ebool[] scanAnswers; // near = true
        ebool[] tipAnswers;
        euint8 target;
        euint8[8] route;
        ebool routeValid;
        ebool targetOpened;
        ebool caught;
        ebool success;
        euint8 caughtAt; // the route step of the first roadblock hit; NOT_CAUGHT, or ILLEGAL_ROUTE
        bool finalSuccess;
        bool finalCaught;
        uint8 finalCaughtAt;
        uint8 finalGold;
        euint64 payout; // gold bars minted for this round: the haul on a getaway, 0 otherwise; the player's eyes only
    }

    struct Safe {
        bool coded;
        uint8 tries;
        euint8[3] code; // digits 1..8
        ebool opened;
        euint8[] exact; // per try: right digit, right place
        euint8[] near; // per try: right digit, wrong place
    }

    mapping(address player => Round) private _rounds;
    mapping(address player => mapping(uint8 target => Safe)) private _safes;
    mapping(address player => uint256) public roundNumber;

    // ---------------------------------------------------------------- events

    event RoundStarted(address indexed player, uint256 round);
    event Scanned(address indexed player, uint8 index);
    event TipBought(address indexed player, uint8 kind, uint8 exitIndex, uint8 index);
    event Spotted(address indexed player);
    event SafeTried(address indexed player, uint8 target, uint8 tryIndex);
    event Reinforced(address indexed player, uint8 roadblocks);
    event PlanCommitted(address indexed player);
    event RoundResolved(address indexed player);
    event Paid(address indexed player);
    event RoundFinalized(address indexed player, bool success, bool caught, uint8 caughtAt, uint8 gold);

    // ---------------------------------------------------------------- errors

    error WrongPhase(Phase expected, Phase actual);
    error RoundExpired();
    error NoScansLeft();
    error NoTipsLeft();
    error AlreadyAsked();
    error BadInformant();
    error BadExit();
    error BadTarget();
    error SafeLocked();
    error TooSoon();
    error NoSightingsLeft();
    error RoundInProgress();

    constructor(HeistGold loot_) {
        loot = loot_;
    }

    // ---------------------------------------------------------------- board data

    /// @dev Cell of each target, matching the targets in frontend/src/game/world.ts.
    function _targetCell(uint8 i) private pure returns (uint8) {
        uint8[8] memory cells = [40, 13, 19, 9, 38, 16, 51, 62];
        return cells[i];
    }

    /// @dev Cell of each exit: North Station, Ring Road, Metro, Bridge.
    function _exitCell(uint8 i) private pure returns (uint8) {
        uint8[4] memory cells = [0, 31, 58, 32];
        return cells[i];
    }

    // ---------------------------------------------------------------- round lifecycle

    /// @notice Start a solo round: the city draws the gold and the police draw three roadblocks, all encrypted.
    ///         Walking away from an active round is allowed; a committed plan has to be resolved first (or expire).
    function startSolo() external {
        Round storage r = _rounds[msg.sender];
        if (r.phase == Phase.Committed || r.phase == Phase.Resolved) {
            if (block.timestamp <= r.startedAt + ROUND_TIME) revert RoundInProgress();
        }
        _reset(msg.sender);
        r = _rounds[msg.sender];
        r.phase = Phase.Active;
        r.startedAt = uint32(block.timestamp);

        r.gold = FHE.randEuint8(TARGETS); // unbiased: 8 is a power of two
        euint8 cell = FHE.asEuint8(_targetCell(0));
        for (uint8 i = 1; i < TARGETS; i++) {
            cell = FHE.select(FHE.eq(r.gold, i), FHE.asEuint8(_targetCell(i)), cell);
        }
        r.goldRow = FHE.shr(cell, 3);
        r.goldCol = FHE.and(cell, 7);
        FHE.allowThis(r.gold);
        FHE.allowThis(r.goldRow);
        FHE.allowThis(r.goldCol);

        for (uint8 i = 0; i < START_ROADBLOCKS; i++) _addRoadblock(r, FHE.randEuint8(BOARD_CELLS));

        roundNumber[msg.sender] += 1;
        emit RoundStarted(msg.sender, roundNumber[msg.sender]);
    }

    function _reset(address player) private {
        delete _rounds[player];
        for (uint8 t = 0; t < TARGETS; t++) delete _safes[player][t];
    }

    // ---------------------------------------------------------------- clues

    /// @notice Scan from where you stand: is the gold within NEAR_BLOCKS blocks (Manhattan distance) of your cell?
    /// @param encCell your cell (row * 8 + column), encrypted in the browser
    function scan(externalEuint8 encCell, bytes calldata inputProof) external {
        Round storage r = _active();
        if (r.scans >= MAX_SCANS) revert NoScansLeft();
        euint8 cell = FHE.fromExternal(encCell, inputProof);
        euint8 d = FHE.add(_absDiff(FHE.shr(cell, 3), r.goldRow), _absDiff(FHE.and(cell, 7), r.goldCol));
        ebool near = FHE.le(d, NEAR_BLOCKS);
        FHE.allowThis(near);
        FHE.allow(near, msg.sender);
        r.scanAnswers.push(near);
        emit Scanned(msg.sender, r.scans);
        r.scans += 1;
        _reinforce(r);
    }

    /// @notice Pay an informant for a yes/no answer computed on the encrypted state.
    /// @param kind 0: is the gold on the east side? 1: is any roadblock in the north half? 2: is there a roadblock next
    ///             to exit `exitIndex`?
    /// @param exitIndex the exit the kid is asked about (kind 2 only)
    function askInformant(uint8 kind, uint8 exitIndex) external {
        Round storage r = _active();
        if (kind > 2) revert BadInformant();
        if (kind == 2 && exitIndex >= EXITS) revert BadExit();
        if (r.tips >= MAX_TIPS) revert NoTipsLeft();
        if (r.askedMask & (uint8(1) << kind) != 0) revert AlreadyAsked();
        ebool answer = _tip(r, kind, exitIndex);
        FHE.allowThis(answer);
        FHE.allow(answer, msg.sender);
        r.tipAnswers.push(answer);
        r.askedMask |= uint8(1) << kind;
        emit TipBought(msg.sender, kind, exitIndex, r.tips);
        r.tips += 1;
        // the answer describes the roadblocks as they were; the police react to the tip afterwards
        _reinforce(r);
    }

    function _tip(Round storage r, uint8 kind, uint8 exitIndex) private returns (ebool answer) {
        if (kind == 0) return FHE.ge(r.goldCol, 4);
        answer = FHE.asEbool(false);
        if (kind == 1) {
            for (uint256 i = 0; i < r.roadblocks.length; i++)
                answer = FHE.or(answer, FHE.lt(r.roadblocks[i], NORTH_HALF));
        } else {
            uint8[] memory around = _around(_exitCell(exitIndex));
            for (uint256 i = 0; i < r.roadblocks.length; i++) {
                answer = FHE.or(answer, _inCells(r.roadblocks[i], around));
            }
        }
    }

    /// @notice A patrol saw the player speeding or loitering. Reported by the game client; rate limited.
    /// @dev Honest limitation: a modified client can skip this report. Documented in docs/PRIVACY_MODEL.md.
    function reportSighting() external {
        Round storage r = _active();
        if (r.sightings >= MAX_SIGHTINGS) revert NoSightingsLeft();
        if (block.timestamp < r.lastSighting + SIGHTING_COOLDOWN) revert TooSoon();
        r.sightings += 1;
        r.lastSighting = uint32(block.timestamp);
        emit Spotted(msg.sender);
        _reinforce(r);
    }

    // ---------------------------------------------------------------- safes

    /// @notice Guess a target's safe code. Answered like Mastermind: how many digits are right and in the right place
    ///         (exact), and how many are right but in the wrong place (near). Both are decrypted for you alone.
    /// @dev The target being tried is public (you are standing at its door); the code and your progress are not.
    ///      On the last try two alarm roadblocks are always added, active only if the safe stayed shut, so nobody can
    ///      tell from the chain whether it opened.
    function trySafe(
        uint8 target,
        externalEuint8 d0,
        externalEuint8 d1,
        externalEuint8 d2,
        bytes calldata inputProof
    ) external {
        Round storage r = _active();
        if (target >= TARGETS) revert BadTarget();
        Safe storage s = _safes[msg.sender][target];
        if (s.tries >= LOCK_TRIES) revert SafeLocked();
        if (!s.coded) {
            for (uint8 i = 0; i < LOCK_DIGITS; i++) {
                s.code[i] = FHE.add(FHE.randEuint8(LOCK_SYMBOLS), 1); // 1..8, unbiased
                FHE.allowThis(s.code[i]);
            }
            s.opened = FHE.asEbool(false);
            s.coded = true;
        }
        euint8[3] memory g = [
            FHE.fromExternal(d0, inputProof),
            FHE.fromExternal(d1, inputProof),
            FHE.fromExternal(d2, inputProof)
        ];
        (euint8 exact, euint8 near) = _feedback(g, s.code);
        // a digit outside 1..8 would work as a blank that matches nothing and make the safe far easier to read:
        // such a guess still uses up a try but scores nothing
        ebool legal = _legalGuess(g);
        exact = FHE.select(legal, exact, FHE.asEuint8(0));
        near = FHE.select(legal, near, FHE.asEuint8(0));
        s.opened = FHE.or(s.opened, FHE.eq(exact, LOCK_DIGITS));
        FHE.allowThis(s.opened);
        FHE.allow(s.opened, msg.sender);
        FHE.allowThis(exact);
        FHE.allow(exact, msg.sender);
        FHE.allowThis(near);
        FHE.allow(near, msg.sender);
        s.exact.push(exact);
        s.near.push(near);
        emit SafeTried(msg.sender, target, s.tries);
        s.tries += 1;
        if (s.tries == LOCK_TRIES) _alarm(r, s.opened);
    }

    /// @dev Every digit is 1..8.
    function _legalGuess(euint8[3] memory g) private returns (ebool legal) {
        legal = FHE.asEbool(true);
        for (uint8 i = 0; i < LOCK_DIGITS; i++) {
            legal = FHE.and(legal, FHE.and(FHE.ge(g[i], 1), FHE.le(g[i], LOCK_SYMBOLS)));
        }
    }

    /// @dev The seventh try: two alarm slots always, live roadblocks only if the safe stayed shut, so the chain can't
    ///      tell whether it opened.
    function _alarm(Round storage r, ebool opened) private {
        uint256 before = r.roadblocks.length;
        for (uint8 i = 0; i < ALARM_ROADBLOCKS; i++) {
            _addRoadblock(r, FHE.select(opened, FHE.asEuint8(NO_ROADBLOCK), FHE.randEuint8(BOARD_CELLS)));
        }
        if (r.roadblocks.length > before) emit Reinforced(msg.sender, uint8(r.roadblocks.length));
    }

    /// @dev Mastermind scoring with repeats counted once: near = sum over symbols of min(count in guess, count in code)
    ///      minus exact.
    function _feedback(euint8[3] memory g, euint8[3] memory c) private returns (euint8 exact, euint8 near) {
        euint8 zero = FHE.asEuint8(0);
        exact = zero;
        for (uint8 i = 0; i < LOCK_DIGITS; i++) exact = FHE.add(exact, FHE.asEuint8(FHE.eq(g[i], c[i])));
        euint8 total = zero;
        for (uint8 sym = 1; sym <= LOCK_SYMBOLS; sym++) {
            euint8 cg = zero;
            euint8 cc = zero;
            for (uint8 i = 0; i < LOCK_DIGITS; i++) {
                cg = FHE.add(cg, FHE.asEuint8(FHE.eq(g[i], sym)));
                cc = FHE.add(cc, FHE.asEuint8(FHE.eq(c[i], sym)));
            }
            total = FHE.add(total, FHE.min(cg, cc));
        }
        near = FHE.sub(total, exact);
    }

    // ---------------------------------------------------------------- the heist

    /// @notice Commit the plan: the target and a route of up to 8 cells to an exit, padded with PAD so its length
    ///         stays hidden. All nine values are encrypted in the browser under one input proof.
    /// @dev Validity is checked on ciphertext: every real cell is on the board, the first touches the target, each
    ///      next cell touches the one before, padding only at the end, and the last real cell is an exit. An invalid
    ///      route counts as caught.
    function commitPlan(
        externalEuint8 encTarget,
        externalEuint8[8] calldata encRoute,
        bytes calldata inputProof
    ) external {
        Round storage r = _active();
        r.target = FHE.fromExternal(encTarget, inputProof);
        for (uint8 i = 0; i < MAX_ROUTE; i++) r.route[i] = FHE.fromExternal(encRoute[i], inputProof);

        euint8 tCell = FHE.asEuint8(_targetCell(0));
        for (uint8 i = 1; i < TARGETS; i++)
            tCell = FHE.select(FHE.eq(r.target, i), FHE.asEuint8(_targetCell(i)), tCell);

        // a cell past 63 would read as a row under the map, where no roadblock can ever be: off the board is illegal
        ebool ok = FHE.lt(r.route[0], BOARD_CELLS);
        ok = FHE.and(ok, _touching(tCell, r.route[0]));
        euint8 last = r.route[0];
        for (uint8 i = 1; i < MAX_ROUTE; i++) {
            ebool pad = FHE.eq(r.route[i], PAD);
            ebool prevPad = FHE.eq(r.route[i - 1], PAD);
            // after the first padding cell everything is padding; otherwise each cell touches the previous one
            ebool step = FHE.and(FHE.lt(r.route[i], BOARD_CELLS), _touching(r.route[i - 1], r.route[i]));
            ok = FHE.and(ok, FHE.or(pad, FHE.and(FHE.not(prevPad), step)));
            last = FHE.select(pad, last, r.route[i]);
        }
        uint8[] memory exits = new uint8[](EXITS);
        for (uint8 i = 0; i < EXITS; i++) exits[i] = _exitCell(i);
        r.routeValid = FHE.and(ok, _inCells(last, exits));

        // only a safe the player opened can be hit
        ebool opened = FHE.asEbool(false);
        for (uint8 t = 0; t < TARGETS; t++) {
            Safe storage s = _safes[msg.sender][t];
            if (s.coded) opened = FHE.or(opened, FHE.and(FHE.eq(r.target, t), s.opened));
        }
        r.targetOpened = opened;

        FHE.allowThis(r.target);
        for (uint8 i = 0; i < MAX_ROUTE; i++) FHE.allowThis(r.route[i]);
        FHE.allowThis(r.routeValid);
        FHE.allowThis(r.targetOpened);
        r.phase = Phase.Committed;
        emit PlanCommitted(msg.sender);
    }

    /// @notice Compute the outcome on ciphertext: is any route cell a roadblock, and did the player take the right,
    ///         opened target? Then make every secret of the round publicly decryptable. Anyone may call it.
    function resolve(address player) external {
        Round storage r = _rounds[player];
        if (r.phase != Phase.Committed) revert WrongPhase(Phase.Committed, r.phase);
        euint8 at = FHE.asEuint8(NOT_CAUGHT);
        for (uint8 k = MAX_ROUTE; k > 0; k--) {
            uint8 i = k - 1;
            ebool blocked = FHE.asEbool(false);
            for (uint256 j = 0; j < r.roadblocks.length; j++)
                blocked = FHE.or(blocked, FHE.eq(r.route[i], r.roadblocks[j]));
            at = FHE.select(blocked, FHE.asEuint8(i), at);
        }
        ebool hit = FHE.ne(at, NOT_CAUGHT);
        r.caught = FHE.or(hit, FHE.not(r.routeValid));
        r.caughtAt = FHE.select(r.routeValid, at, FHE.asEuint8(ILLEGAL_ROUTE));
        r.success = FHE.and(FHE.and(FHE.eq(r.target, r.gold), r.targetOpened), FHE.not(r.caught));

        FHE.allowThis(r.caught);
        FHE.allowThis(r.caughtAt);
        FHE.allowThis(r.success);
        // the reveal: every secret of the round can now be decrypted by anyone, so anyone can check the result
        FHE.makePubliclyDecryptable(r.success);
        FHE.makePubliclyDecryptable(r.caught);
        FHE.makePubliclyDecryptable(r.caughtAt);
        FHE.makePubliclyDecryptable(r.gold);
        FHE.makePubliclyDecryptable(r.target);
        FHE.makePubliclyDecryptable(r.routeValid);
        FHE.makePubliclyDecryptable(r.targetOpened);
        for (uint8 i = 0; i < MAX_ROUTE; i++) FHE.makePubliclyDecryptable(r.route[i]);
        for (uint256 i = 0; i < r.roadblocks.length; i++) FHE.makePubliclyDecryptable(r.roadblocks[i]);
        _pay(r, player);
        r.phase = Phase.Resolved;
        emit RoundResolved(player);
    }

    /// @notice Record the decrypted outcome after checking the KMS signatures. Anyone may call it (a keeper does).
    /// @param player whose round to finalize
    /// @param decryptionProof the KMS signatures returned with the public decryption
    /// @param abiEncodedCleartexts abi.encode(success, caught, caughtAt, gold), in the order of `outcomeHandles`
    function finalize(address player, bytes calldata abiEncodedCleartexts, bytes calldata decryptionProof) external {
        Round storage r = _rounds[player];
        // the phase guard is the replay protection: checkSignatures itself does not stop a second submission
        if (r.phase != Phase.Resolved) revert WrongPhase(Phase.Resolved, r.phase);
        FHE.checkSignatures(outcomeHandles(player), abiEncodedCleartexts, decryptionProof);
        (bool success, bool caught, uint8 caughtAt, uint8 gold) = abi.decode(
            abiEncodedCleartexts,
            (bool, bool, uint8, uint8)
        );
        r.finalSuccess = success;
        r.finalCaught = caught;
        r.finalCaughtAt = caughtAt;
        r.finalGold = gold;
        r.phase = Phase.Finalized;
        emit RoundFinalized(player, success, caught, caughtAt, gold);
    }

    // ---------------------------------------------------------------- views

    function phaseOf(address player) external view returns (Phase) {
        return _rounds[player].phase;
    }

    /// @notice Public counters of a round: what the police (and everyone) can see.
    function publicState(
        address player
    )
        external
        view
        returns (Phase phase, uint32 startedAt, uint8 scans, uint8 tips, uint8 sightings, uint8 roadblockCount)
    {
        Round storage r = _rounds[player];
        return (r.phase, r.startedAt, r.scans, r.tips, r.sightings, uint8(r.roadblocks.length));
    }

    function scanAnswer(address player, uint8 i) external view returns (ebool) {
        return _rounds[player].scanAnswers[i];
    }

    function tipAnswer(address player, uint8 i) external view returns (ebool) {
        return _rounds[player].tipAnswers[i];
    }

    function safeTries(address player, uint8 target) external view returns (uint8) {
        return _safes[player][target].tries;
    }

    function safeFeedback(address player, uint8 target, uint8 i) external view returns (euint8 exact, euint8 near) {
        Safe storage s = _safes[player][target];
        return (s.exact[i], s.near[i]);
    }

    function safeOpened(address player, uint8 target) external view returns (ebool) {
        return _safes[player][target].opened;
    }

    /// @notice Gold bars this round paid the player (encrypted; the player can decrypt it, nobody else).
    function payoutHandle(address player) external view returns (euint64) {
        return _rounds[player].payout;
    }

    /// @notice Handle of the gold. Handles are public anyway; the ACL is what keeps the value secret.
    function goldHandle(address player) external view returns (euint8) {
        return _rounds[player].gold;
    }

    function safeCodeHandles(address player, uint8 target) external view returns (euint8[3] memory) {
        return _safes[player][target].code;
    }

    function roadblocks(address player) external view returns (euint8[] memory) {
        return _rounds[player].roadblocks;
    }

    function planHandles(
        address player
    ) external view returns (euint8 target, euint8[8] memory route, ebool routeValid, ebool targetOpened) {
        Round storage r = _rounds[player];
        return (r.target, r.route, r.routeValid, r.targetOpened);
    }

    /// @notice The handles `finalize` verifies, in order: success, caught, caughtAt, gold.
    function outcomeHandles(address player) public view returns (bytes32[] memory handles) {
        Round storage r = _rounds[player];
        handles = new bytes32[](4);
        handles[0] = FHE.toBytes32(r.success);
        handles[1] = FHE.toBytes32(r.caught);
        handles[2] = FHE.toBytes32(r.caughtAt);
        handles[3] = FHE.toBytes32(r.gold);
    }

    function finalOutcome(
        address player
    ) external view returns (bool success, bool caught, uint8 caughtAt, uint8 gold) {
        Round storage r = _rounds[player];
        return (r.finalSuccess, r.finalCaught, r.finalCaughtAt, r.finalGold);
    }

    // ---------------------------------------------------------------- helpers

    /// @dev Mint the haul on a getaway, 0 otherwise. Both mint, so a loss and a win look the same in the token; the
    ///      haul itself stays encrypted and is not part of the public replay.
    function _pay(Round storage r, address player) private {
        euint64 haul = FHE.add(FHE.randEuint64(HAUL_SPREAD), HAUL_MIN);
        euint64 paid = FHE.select(r.success, haul, FHE.asEuint64(0));
        FHE.allowTransient(paid, address(loot));
        euint64 minted = loot.mint(player, paid);
        FHE.allowThis(minted);
        FHE.allow(minted, player);
        r.payout = minted;
        emit Paid(player);
    }

    function _active() private view returns (Round storage r) {
        r = _rounds[msg.sender];
        if (r.phase != Phase.Active) revert WrongPhase(Phase.Active, r.phase);
        if (block.timestamp > r.startedAt + ROUND_TIME) revert RoundExpired();
    }

    /// @dev Every action is visible on the chain, so the police seal one more random roadblock (up to the cap).
    function _reinforce(Round storage r) private {
        if (r.roadblocks.length >= MAX_ROADBLOCKS) return;
        _addRoadblock(r, FHE.randEuint8(BOARD_CELLS));
        emit Reinforced(msg.sender, uint8(r.roadblocks.length));
    }

    function _addRoadblock(Round storage r, euint8 cell) private {
        if (r.roadblocks.length >= MAX_ROADBLOCKS) return;
        FHE.allowThis(cell);
        r.roadblocks.push(cell);
    }

    function _absDiff(euint8 a, euint8 b) private returns (euint8) {
        return FHE.select(FHE.ge(a, b), FHE.sub(a, b), FHE.sub(b, a));
    }

    /// @dev Two cells share a side (Manhattan distance exactly 1).
    function _touching(euint8 a, euint8 b) private returns (ebool) {
        euint8 d = FHE.add(_absDiff(FHE.shr(a, 3), FHE.shr(b, 3)), _absDiff(FHE.and(a, 7), FHE.and(b, 7)));
        return FHE.eq(d, 1);
    }

    /// @dev Is the encrypted cell one of these public cells?
    function _inCells(euint8 x, uint8[] memory cells) private returns (ebool any) {
        any = FHE.eq(x, cells[0]);
        for (uint256 i = 1; i < cells.length; i++) any = FHE.or(any, FHE.eq(x, cells[i]));
    }

    /// @dev An exit cell and its neighbours on the board (Manhattan distance up to 1).
    function _around(uint8 cell) private pure returns (uint8[] memory out) {
        uint8[5] memory all;
        uint256 n = 0;
        for (uint8 x = 0; x < BOARD_CELLS; x++) {
            uint8 dr = x >> 3 > cell >> 3 ? (x >> 3) - (cell >> 3) : (cell >> 3) - (x >> 3);
            uint8 dc = x & 7 > cell & 7 ? (x & 7) - (cell & 7) : (cell & 7) - (x & 7);
            if (dr + dc <= 1) all[n++] = x;
        }
        out = new uint8[](n);
        for (uint256 i = 0; i < n; i++) out[i] = all[i];
    }
}
