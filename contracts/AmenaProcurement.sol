// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";
import {AmenaRoleIds} from "./AmenaRoleIds.sol";

/// @title AmenaProcurement
/// @notice Purchase orders, delivery receipt co-signed by the designated beneficiary
///         representative (or disputed and resolved by the controller), and invoice
///         verification by the NGO finance officer.
/// @dev Amounts are in millimes (1 TND = 1,000 millimes). Documents stay off-chain;
///      only their SHA-256 hash is stored.
///      v2 (after audit, see docs/AUDIT.md): roles are re-checked at every step (AUD-01,
///      AUD-03) and the constructor rejects a zero address (AUD-06).
contract AmenaProcurement {
    enum OrderStatus {
        Issued,
        Accepted,
        Delivered,
        Cancelled
    }

    enum EvidenceStatus {
        None,
        Submitted,
        Verified,
        Disputed,
        Rejected
    }

    struct PurchaseOrder {
        uint256 orderId;
        bytes32 campaignId;
        bytes32 allocationId;
        address issuedBy;
        address supplier;
        address beneficiaryRep;
        uint256 totalAmount;
        bytes32 itemsHash;
        bytes32 receiptHash;
        EvidenceStatus receiptStatus;
        bytes32 invoiceHash;
        EvidenceStatus invoiceStatus;
        OrderStatus status;
        uint64 issuedAt;
    }

    IAccessControl public immutable roles;
    uint256 public orderCount;
    mapping(uint256 => PurchaseOrder) private _orders;

    event OrderIssued(
        uint256 indexed orderId,
        bytes32 indexed campaignId,
        bytes32 allocationId,
        address indexed supplier,
        uint256 totalAmount
    );
    event OrderAccepted(uint256 indexed orderId);
    event OrderCancelled(uint256 indexed orderId, address indexed by);
    event DeliveryReceiptSubmitted(uint256 indexed orderId, bytes32 receiptHash);
    event DeliveryConfirmed(uint256 indexed orderId, address indexed beneficiaryRep);
    event DeliveryDisputed(uint256 indexed orderId, address indexed beneficiaryRep, bytes32 reasonHash);
    event DisputeResolved(uint256 indexed orderId, address indexed controller, bool accepted);
    event InvoiceSubmitted(uint256 indexed orderId, bytes32 invoiceHash);
    event InvoiceVerified(uint256 indexed orderId, address indexed verifiedBy);
    event InvoiceRejected(uint256 indexed orderId, address indexed by, bytes32 reasonHash);

    error MissingRole(bytes32 role, address account);
    error NotOrderSupplier();
    error NotOrderBeneficiaryRep();
    error InvalidOrderStatus(OrderStatus current);
    error InvalidEvidenceStatus(EvidenceStatus current);
    error InvalidInput();
    error OrderNotFound();
    error ZeroAddress();

    modifier onlyRole(bytes32 role) {
        _requireRole(role, msg.sender);
        _;
    }

    constructor(address rolesAddress) {
        if (rolesAddress == address(0)) revert ZeroAddress();
        roles = IAccessControl(rolesAddress);
    }

    // ------------------------------------------------------------------ orders

    /// @notice NGO finance officer issues a purchase order to an approved supplier.
    function createOrder(
        bytes32 campaignId,
        bytes32 allocationId,
        address supplier,
        address beneficiaryRep,
        uint256 totalAmount,
        bytes32 itemsHash
    ) external onlyRole(AmenaRoleIds.NGO_FINANCE_ROLE) returns (uint256 orderId) {
        if (campaignId == bytes32(0) || allocationId == bytes32(0) || itemsHash == bytes32(0)) {
            revert InvalidInput();
        }
        if (totalAmount == 0) revert InvalidInput();
        if (!roles.hasRole(AmenaRoleIds.SUPPLIER_ROLE, supplier)) {
            revert MissingRole(AmenaRoleIds.SUPPLIER_ROLE, supplier);
        }
        if (!roles.hasRole(AmenaRoleIds.BENEFICIARY_REP_ROLE, beneficiaryRep)) {
            revert MissingRole(AmenaRoleIds.BENEFICIARY_REP_ROLE, beneficiaryRep);
        }

        orderId = ++orderCount;
        PurchaseOrder storage o = _orders[orderId];
        o.orderId = orderId;
        o.campaignId = campaignId;
        o.allocationId = allocationId;
        o.issuedBy = msg.sender;
        o.supplier = supplier;
        o.beneficiaryRep = beneficiaryRep;
        o.totalAmount = totalAmount;
        o.itemsHash = itemsHash;
        o.status = OrderStatus.Issued;
        o.issuedAt = uint64(block.timestamp);

        emit OrderIssued(orderId, campaignId, allocationId, supplier, totalAmount);
    }

    /// @notice The order's supplier accepts it. The supplier must still be approved.
    function acceptOrder(uint256 orderId) external {
        PurchaseOrder storage o = _order(orderId);
        if (msg.sender != o.supplier) revert NotOrderSupplier();
        if (o.status != OrderStatus.Issued) revert InvalidOrderStatus(o.status);
        _requireRole(AmenaRoleIds.SUPPLIER_ROLE, msg.sender);
        o.status = OrderStatus.Accepted;
        emit OrderAccepted(orderId);
    }

    /// @notice NGO finance officer cancels an order that has not been delivered and has
    ///         no receipt waiting for a decision.
    function cancelOrder(uint256 orderId) external onlyRole(AmenaRoleIds.NGO_FINANCE_ROLE) {
        PurchaseOrder storage o = _order(orderId);
        if (o.status != OrderStatus.Issued && o.status != OrderStatus.Accepted) {
            revert InvalidOrderStatus(o.status);
        }
        if (o.receiptStatus == EvidenceStatus.Submitted || o.receiptStatus == EvidenceStatus.Disputed) {
            revert InvalidEvidenceStatus(o.receiptStatus);
        }
        o.status = OrderStatus.Cancelled;
        emit OrderCancelled(orderId, msg.sender);
    }

    // ------------------------------------------------------------------ delivery

    /// @notice The supplier submits the hash of the delivery receipt.
    function submitDeliveryReceipt(uint256 orderId, bytes32 receiptHash) external {
        PurchaseOrder storage o = _order(orderId);
        if (msg.sender != o.supplier) revert NotOrderSupplier();
        if (o.status != OrderStatus.Accepted) revert InvalidOrderStatus(o.status);
        _requireRole(AmenaRoleIds.SUPPLIER_ROLE, msg.sender); // AUD-01: suspended supplier
        if (o.receiptStatus != EvidenceStatus.None && o.receiptStatus != EvidenceStatus.Rejected) {
            revert InvalidEvidenceStatus(o.receiptStatus);
        }
        if (receiptHash == bytes32(0)) revert InvalidInput();
        o.receiptHash = receiptHash;
        o.receiptStatus = EvidenceStatus.Submitted;
        emit DeliveryReceiptSubmitted(orderId, receiptHash);
    }

    /// @notice The designated beneficiary representative co-signs the receipt.
    ///         The order becomes Delivered automatically.
    function confirmDelivery(uint256 orderId) external {
        PurchaseOrder storage o = _order(orderId);
        if (msg.sender != o.beneficiaryRep) revert NotOrderBeneficiaryRep();
        _requireRole(AmenaRoleIds.BENEFICIARY_REP_ROLE, msg.sender); // AUD-03: revoked representative
        if (o.receiptStatus != EvidenceStatus.Submitted) revert InvalidEvidenceStatus(o.receiptStatus);
        o.receiptStatus = EvidenceStatus.Verified;
        o.status = OrderStatus.Delivered;
        emit DeliveryConfirmed(orderId, msg.sender);
    }

    /// @notice The designated beneficiary representative disputes the receipt.
    function disputeDelivery(uint256 orderId, bytes32 reasonHash) external {
        PurchaseOrder storage o = _order(orderId);
        if (msg.sender != o.beneficiaryRep) revert NotOrderBeneficiaryRep();
        _requireRole(AmenaRoleIds.BENEFICIARY_REP_ROLE, msg.sender); // AUD-03
        if (o.receiptStatus != EvidenceStatus.Submitted) revert InvalidEvidenceStatus(o.receiptStatus);
        if (reasonHash == bytes32(0)) revert InvalidInput();
        o.receiptStatus = EvidenceStatus.Disputed;
        emit DeliveryDisputed(orderId, msg.sender, reasonHash);
    }

    /// @notice The independent controller decides on disputed delivery evidence.
    /// @param accepted true: receipt verified and order Delivered; false: receipt rejected
    ///        (the supplier may resubmit).
    function resolveDispute(uint256 orderId, bool accepted) external onlyRole(AmenaRoleIds.CONTROLLER_ROLE) {
        PurchaseOrder storage o = _order(orderId);
        if (o.receiptStatus != EvidenceStatus.Disputed) revert InvalidEvidenceStatus(o.receiptStatus);
        if (accepted) {
            o.receiptStatus = EvidenceStatus.Verified;
            o.status = OrderStatus.Delivered;
        } else {
            o.receiptStatus = EvidenceStatus.Rejected;
        }
        emit DisputeResolved(orderId, msg.sender, accepted);
    }

    // ------------------------------------------------------------------ invoice

    /// @notice The supplier submits the hash of the invoice, after delivery.
    function submitInvoice(uint256 orderId, bytes32 invoiceHash) external {
        PurchaseOrder storage o = _order(orderId);
        if (msg.sender != o.supplier) revert NotOrderSupplier();
        if (o.status != OrderStatus.Delivered) revert InvalidOrderStatus(o.status);
        _requireRole(AmenaRoleIds.SUPPLIER_ROLE, msg.sender); // AUD-01: suspended supplier
        if (o.invoiceStatus != EvidenceStatus.None && o.invoiceStatus != EvidenceStatus.Rejected) {
            revert InvalidEvidenceStatus(o.invoiceStatus);
        }
        if (invoiceHash == bytes32(0)) revert InvalidInput();
        o.invoiceHash = invoiceHash;
        o.invoiceStatus = EvidenceStatus.Submitted;
        emit InvoiceSubmitted(orderId, invoiceHash);
    }

    /// @notice NGO finance officer verifies the invoice.
    function verifyInvoice(uint256 orderId) external onlyRole(AmenaRoleIds.NGO_FINANCE_ROLE) {
        PurchaseOrder storage o = _order(orderId);
        if (o.invoiceStatus != EvidenceStatus.Submitted) revert InvalidEvidenceStatus(o.invoiceStatus);
        o.invoiceStatus = EvidenceStatus.Verified;
        emit InvoiceVerified(orderId, msg.sender);
    }

    /// @notice NGO finance officer rejects the invoice with a reason; the supplier may resubmit.
    function rejectInvoice(uint256 orderId, bytes32 reasonHash) external onlyRole(AmenaRoleIds.NGO_FINANCE_ROLE) {
        PurchaseOrder storage o = _order(orderId);
        if (o.invoiceStatus != EvidenceStatus.Submitted) revert InvalidEvidenceStatus(o.invoiceStatus);
        if (reasonHash == bytes32(0)) revert InvalidInput();
        o.invoiceStatus = EvidenceStatus.Rejected;
        emit InvoiceRejected(orderId, msg.sender, reasonHash);
    }

    // ------------------------------------------------------------------ views

    function getOrder(uint256 orderId) external view returns (PurchaseOrder memory) {
        return _order(orderId);
    }

    /// @notice True when the order is delivered and its invoice is verified.
    function isPayable(uint256 orderId) external view returns (bool) {
        PurchaseOrder storage o = _orders[orderId];
        return o.status == OrderStatus.Delivered && o.invoiceStatus == EvidenceStatus.Verified;
    }

    function _requireRole(bytes32 role, address account) internal view {
        if (!roles.hasRole(role, account)) revert MissingRole(role, account);
    }

    function _order(uint256 orderId) internal view returns (PurchaseOrder storage o) {
        if (orderId == 0 || orderId > orderCount) revert OrderNotFound();
        o = _orders[orderId];
    }
}
