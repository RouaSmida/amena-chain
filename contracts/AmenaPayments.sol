// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";
import {AmenaRoleIds} from "./AmenaRoleIds.sol";
import {AmenaProcurement} from "./AmenaProcurement.sol";

/// @title AmenaPayments
/// @notice Payment requests for delivered orders: request, approve, reject, settle.
///         Real TND moves in the partner bank's system; the bank records the settlement
///         here with the hash of its transfer reference.
/// @dev Amounts are in millimes. Strictly above CONTROLLER_THRESHOLD (1,000 TND) the
///      independent controller must co-sign in addition to the treasurer.
///      v2 (after audit, see docs/AUDIT.md): a suspended supplier cannot be paid (AUD-01);
///      constructor rejects zero addresses (AUD-06) and a procurement contract that uses
///      another role registry (AUD-07).
contract AmenaPayments {
    uint256 public constant CONTROLLER_THRESHOLD = 1_000_000; // 1,000 TND in millimes

    enum PaymentStatus {
        Requested,
        Approved,
        Settled,
        Rejected
    }

    struct Payment {
        uint256 paymentId;
        uint256 orderId;
        address supplier;
        uint256 amount;
        address requestedBy;
        address treasurerApproval;
        address controllerApproval;
        bool needsController;
        bytes32 bankReferenceHash;
        bytes32 rejectionReasonHash;
        PaymentStatus status;
    }

    IAccessControl public immutable roles;
    AmenaProcurement public immutable procurement;

    uint256 public paymentCount;
    mapping(uint256 => Payment) private _payments;
    /// @notice orderId => id of its active (non-rejected) payment, 0 if none
    mapping(uint256 => uint256) public activePaymentOf;

    event PaymentRequested(
        uint256 indexed paymentId,
        uint256 indexed orderId,
        address indexed supplier,
        uint256 amount,
        address requestedBy
    );
    event PaymentApproved(uint256 indexed paymentId, address indexed approver, bytes32 role);
    event PaymentFullyApproved(uint256 indexed paymentId);
    event PaymentRejected(uint256 indexed paymentId, address indexed by, bytes32 reasonHash);
    event PaymentSettled(uint256 indexed paymentId, bytes32 bankReferenceHash);

    error MissingRole(bytes32 role, address account);
    error OrderNotPayable(uint256 orderId);
    error PaymentAlreadyExists(uint256 orderId, uint256 paymentId);
    error RequesterCannotApprove();
    error ControllerMustDifferFromTreasurer();
    error AlreadyApproved();
    error ControllerNotRequired();
    error UnauthorizedRejecter(address account);
    error InvalidPaymentStatus(PaymentStatus current);
    error InvalidInput();
    error PaymentNotFound();
    error SupplierSuspended(address supplier);
    error ZeroAddress();
    error RolesMismatch();

    modifier onlyRole(bytes32 role) {
        if (!roles.hasRole(role, msg.sender)) revert MissingRole(role, msg.sender);
        _;
    }

    constructor(address rolesAddress, address procurementAddress) {
        if (rolesAddress == address(0) || procurementAddress == address(0)) revert ZeroAddress();
        roles = IAccessControl(rolesAddress);
        procurement = AmenaProcurement(procurementAddress);
        if (address(procurement.roles()) != rolesAddress) revert RolesMismatch();
    }

    /// @notice NGO finance officer requests payment of a delivered order whose invoice is
    ///         verified. Amount and supplier are read from the order.
    function requestPayment(uint256 orderId) external onlyRole(AmenaRoleIds.NGO_FINANCE_ROLE) returns (uint256 paymentId) {
        if (!procurement.isPayable(orderId)) revert OrderNotPayable(orderId);
        uint256 existing = activePaymentOf[orderId];
        if (existing != 0) revert PaymentAlreadyExists(orderId, existing);

        AmenaProcurement.PurchaseOrder memory o = procurement.getOrder(orderId);
        _requireSupplierActive(o.supplier); // AUD-01

        paymentId = ++paymentCount;
        Payment storage p = _payments[paymentId];
        p.paymentId = paymentId;
        p.orderId = orderId;
        p.supplier = o.supplier;
        p.amount = o.totalAmount;
        p.requestedBy = msg.sender;
        p.needsController = o.totalAmount > CONTROLLER_THRESHOLD;
        p.status = PaymentStatus.Requested;
        activePaymentOf[orderId] = paymentId;

        emit PaymentRequested(paymentId, orderId, o.supplier, o.totalAmount, msg.sender);
    }

    /// @notice NGO treasurer approves. Enough on its own at or below 1,000 TND.
    function approveAsTreasurer(uint256 paymentId) external onlyRole(AmenaRoleIds.TREASURER_ROLE) {
        Payment storage p = _payment(paymentId);
        if (p.status != PaymentStatus.Requested) revert InvalidPaymentStatus(p.status);
        if (msg.sender == p.requestedBy) revert RequesterCannotApprove();
        if (p.treasurerApproval != address(0)) revert AlreadyApproved();
        if (msg.sender == p.controllerApproval) revert ControllerMustDifferFromTreasurer();

        p.treasurerApproval = msg.sender;
        emit PaymentApproved(paymentId, msg.sender, AmenaRoleIds.TREASURER_ROLE);
        _tryFinalApproval(paymentId, p);
    }

    /// @notice Independent controller co-signs a payment strictly above 1,000 TND.
    function approveAsController(uint256 paymentId) external onlyRole(AmenaRoleIds.CONTROLLER_ROLE) {
        Payment storage p = _payment(paymentId);
        if (p.status != PaymentStatus.Requested) revert InvalidPaymentStatus(p.status);
        if (!p.needsController) revert ControllerNotRequired();
        if (msg.sender == p.requestedBy) revert RequesterCannotApprove();
        if (p.controllerApproval != address(0)) revert AlreadyApproved();
        if (msg.sender == p.treasurerApproval) revert ControllerMustDifferFromTreasurer();

        p.controllerApproval = msg.sender;
        emit PaymentApproved(paymentId, msg.sender, AmenaRoleIds.CONTROLLER_ROLE);
        _tryFinalApproval(paymentId, p);
    }

    /// @notice Treasurer or controller reject a requested payment; the bank may reject a
    ///         requested or approved payment. A rejected payment frees the order.
    function rejectPayment(uint256 paymentId, bytes32 reasonHash) external {
        Payment storage p = _payment(paymentId);
        if (reasonHash == bytes32(0)) revert InvalidInput();

        bool isBank = roles.hasRole(AmenaRoleIds.BANK_ROLE, msg.sender);
        if (p.status == PaymentStatus.Requested) {
            if (
                !isBank &&
                !roles.hasRole(AmenaRoleIds.TREASURER_ROLE, msg.sender) &&
                !roles.hasRole(AmenaRoleIds.CONTROLLER_ROLE, msg.sender)
            ) revert UnauthorizedRejecter(msg.sender);
        } else if (p.status == PaymentStatus.Approved) {
            if (!isBank) revert UnauthorizedRejecter(msg.sender);
        } else {
            revert InvalidPaymentStatus(p.status);
        }
        if (msg.sender == p.requestedBy) revert RequesterCannotApprove();

        p.status = PaymentStatus.Rejected;
        p.rejectionReasonHash = reasonHash;
        delete activePaymentOf[p.orderId];
        emit PaymentRejected(paymentId, msg.sender, reasonHash);
    }

    /// @notice Only the partner bank settles an approved payment, after the real transfer,
    ///         and records the hash of its bank reference.
    function settlePayment(uint256 paymentId, bytes32 bankReferenceHash) external onlyRole(AmenaRoleIds.BANK_ROLE) {
        Payment storage p = _payment(paymentId);
        if (p.status != PaymentStatus.Approved) revert InvalidPaymentStatus(p.status);
        if (bankReferenceHash == bytes32(0)) revert InvalidInput();
        _requireSupplierActive(p.supplier); // AUD-01: bank must reject instead
        p.bankReferenceHash = bankReferenceHash;
        p.status = PaymentStatus.Settled;
        emit PaymentSettled(paymentId, bankReferenceHash);
    }

    function getPayment(uint256 paymentId) external view returns (Payment memory) {
        return _payment(paymentId);
    }

    function _requireSupplierActive(address supplier) internal view {
        if (!roles.hasRole(AmenaRoleIds.SUPPLIER_ROLE, supplier)) revert SupplierSuspended(supplier);
    }

    function _tryFinalApproval(uint256 paymentId, Payment storage p) internal {
        if (p.treasurerApproval != address(0) && (!p.needsController || p.controllerApproval != address(0))) {
            p.status = PaymentStatus.Approved;
            emit PaymentFullyApproved(paymentId);
        }
    }

    function _payment(uint256 paymentId) internal view returns (Payment storage p) {
        if (paymentId == 0 || paymentId > paymentCount) revert PaymentNotFound();
        p = _payments[paymentId];
    }
}
