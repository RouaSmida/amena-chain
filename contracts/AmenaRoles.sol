// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {AmenaRoleIds} from "./AmenaRoleIds.sol";

/// @title AmenaRoles
/// @notice Role registry of the AMENA network. Who may do what.
/// @dev ADMIN_ROLE is OpenZeppelin's DEFAULT_ADMIN_ROLE. In the prototype it is held by the
///      deployer; in the target design it is held by a governance multisig of the members.
///      The partner bank administers SUPPLIER_ROLE: it approves and suspends suppliers.
///      v2 (after audit, see docs/AUDIT.md):
///      - AUD-02/AUD-04: independent roles (admin, supplier, beneficiary representative,
///        auditor) are exclusive: an account holding one cannot hold any other role.
///      - AUD-05: the last admin cannot be revoked or renounce.
///      - AUD-06: no zero address; admin and bank must differ.
contract AmenaRoles is AccessControl {
    bytes32 public constant ADMIN_ROLE = DEFAULT_ADMIN_ROLE;
    bytes32 public constant NGO_FINANCE_ROLE = AmenaRoleIds.NGO_FINANCE_ROLE;
    bytes32 public constant TREASURER_ROLE = AmenaRoleIds.TREASURER_ROLE;
    bytes32 public constant BANK_ROLE = AmenaRoleIds.BANK_ROLE;
    bytes32 public constant CONTROLLER_ROLE = AmenaRoleIds.CONTROLLER_ROLE;
    bytes32 public constant SUPPLIER_ROLE = AmenaRoleIds.SUPPLIER_ROLE;
    bytes32 public constant BENEFICIARY_REP_ROLE = AmenaRoleIds.BENEFICIARY_REP_ROLE;
    bytes32 public constant AUDITOR_ROLE = AmenaRoleIds.AUDITOR_ROLE;

    error ZeroAddress();
    error RoleConflict(bytes32 role, bytes32 existingRole, address account);
    error LastAdminCannotBeRemoved();

    /// @notice Number of accounts holding ADMIN_ROLE (AUD-05).
    uint256 public adminCount;

    /// @param admin account that receives ADMIN_ROLE (governance)
    /// @param bank  partner bank account; receives BANK_ROLE and administers SUPPLIER_ROLE
    constructor(address admin, address bank) {
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(BANK_ROLE, bank); // reverts with RoleConflict if bank == admin
        _setRoleAdmin(SUPPLIER_ROLE, BANK_ROLE);
    }

    /// @notice True for roles that must not be combined with any other role.
    function isExclusiveRole(bytes32 role) public pure returns (bool) {
        return
            role == DEFAULT_ADMIN_ROLE ||
            role == AmenaRoleIds.SUPPLIER_ROLE ||
            role == AmenaRoleIds.BENEFICIARY_REP_ROLE ||
            role == AmenaRoleIds.AUDITOR_ROLE;
    }

    function _grantRole(bytes32 role, address account) internal override returns (bool) {
        if (account == address(0)) revert ZeroAddress();
        if (!hasRole(role, account)) _checkNoConflict(role, account);
        bool granted = super._grantRole(role, account);
        if (granted && role == DEFAULT_ADMIN_ROLE) adminCount++;
        return granted;
    }

    function _revokeRole(bytes32 role, address account) internal override returns (bool) {
        if (role == DEFAULT_ADMIN_ROLE && hasRole(role, account) && adminCount == 1) {
            revert LastAdminCannotBeRemoved();
        }
        bool revoked = super._revokeRole(role, account);
        if (revoked && role == DEFAULT_ADMIN_ROLE) adminCount--;
        return revoked;
    }

    function _checkNoConflict(bytes32 role, address account) private view {
        bytes32[8] memory all = [
            DEFAULT_ADMIN_ROLE,
            AmenaRoleIds.NGO_FINANCE_ROLE,
            AmenaRoleIds.TREASURER_ROLE,
            AmenaRoleIds.BANK_ROLE,
            AmenaRoleIds.CONTROLLER_ROLE,
            AmenaRoleIds.SUPPLIER_ROLE,
            AmenaRoleIds.BENEFICIARY_REP_ROLE,
            AmenaRoleIds.AUDITOR_ROLE
        ];
        bool newIsExclusive = isExclusiveRole(role);
        for (uint256 i = 0; i < all.length; i++) {
            bytes32 existing = all[i];
            if (existing != role && hasRole(existing, account) && (newIsExclusive || isExclusiveRole(existing))) {
                revert RoleConflict(role, existing, account);
            }
        }
    }
}
