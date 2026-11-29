import { parseAbi } from "viem";

// Mirrors contracts/src/DwindleDesk.sol and contracts/src/DwindleBook.sol (v2, commit bfa2464).
export const deskAbi = parseAbi([
  "struct SaleParams { uint256 supply; uint256 startPrice; uint256 floorPrice; uint256 decayPerSecond; uint256 startTime; uint256 reclaimAfter; }",
  "struct Sale { SaleParams p; address seller; uint64 saleNo; uint8 state; bool origin; uint256 proceeds; }",
  "function sale(uint256 saleId) view returns (Sale)",
  "function ownerOf(uint256 tokenId) view returns (address)",
  "function nextBidId() view returns (uint256)",
  "function priceNow(uint256 saleId) view returns (uint256)",
  "function bids(uint256 bidId) view returns (address bidder, uint256 saleId, uint256 paid, uint256 placedAt, uint8 state)",
  "function bid(uint256 saleId) payable returns (uint256 bidId)",
  "function reclaim(uint256 bidId)",
  "function createSale(SaleParams p) returns (uint256 saleId)",
  "event SaleCreated(uint256 indexed saleId, address indexed seller, uint256 supply, uint256 startPrice, uint256 floorPrice, uint256 decayPerSecond, uint256 startTime, uint256 reclaimAfter)",
  "error BadParams()",
  "event BidPlaced(uint256 indexed bidId, uint256 indexed saleId, address indexed bidder, uint256 paid, uint256 placedAt)",
  "event Settled(uint256 indexed bidId, uint256 indexed saleId, address indexed bidder, bool filled, uint256 serial, uint256 tokenId)",
  "event FillVoided(uint256 indexed bidId, uint256 indexed saleId, uint256 serial)",
  "event Reclaimed(uint256 indexed bidId, uint256 indexed saleId, address indexed bidder, uint256 amount)",
  "error SaleNotActive(uint256 saleId)",
  "error SaleNotStarted(uint256 saleId, uint256 startTime)",
  "error BidTooLow(uint256 sent, uint256 price)",
  "error NotBidder()",
  "error NotOpen(uint8 state)",
  "error TooEarly(uint256 reclaimableAt)",
]);

export const bookAbi = parseAbi([
  "function books(uint256 saleId) view returns (uint256 supply, uint256 sold, uint64 saleNo, uint256 originChainId, bool closed)",
  "event Decision(uint256 indexed chainId, uint256 indexed saleId, uint256 indexed bidId, bool filled, uint256 serial, uint256 originBlock, uint256 originTxHash)",
]);

/** DwindleDesk.SaleState */
export const SALE_STATE = ["none", "pending", "active", "closed"] as const;
