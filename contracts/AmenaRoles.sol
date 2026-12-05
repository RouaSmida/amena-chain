// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {AmenaRoleIds} from "./AmenaRoleIds.sol";

/// @title AmenaRoles
/// @notice Role registry of the AMENA network. Who may do what.
/// @dev ADMIN_ROLE is OpenZeppelin's DEFAULT_ADMIN_ROLE. In the prototype it is held by the
///      deployer; in the target design it is held by a governance multisig of the members.
///      The partner bank administers SUPPLIER_ROLE: it approves and suspends suppliers.
contract AmenaRoles is AccessControl {
    bytes32 public constant ADMIN_ROLE = DEFAULT_ADMIN_ROLE;
    bytes32 public constant NGO_FINANCE_ROLE = AmenaRoleIds.NGO_FINANCE_ROLE;
    bytes32 public constant TREASURER_ROLE = AmenaRoleIds.TREASURER_ROLE;
    bytes32 public constant BANK_ROLE = AmenaRoleIds.BANK_ROLE;
    bytes32 public constant CONTROLLER_ROLE = AmenaRoleIds.CONTROLLER_ROLE;
    bytes32 public constant SUPPLIER_ROLE = AmenaRoleIds.SUPPLIER_ROLE;
    bytes32 public constant BENEFICIARY_REP_ROLE = AmenaRoleIds.BENEFICIARY_REP_ROLE;
    bytes32 public constant AUDITOR_ROLE = AmenaRoleIds.AUDITOR_ROLE;

    /// @param admin account that receives ADMIN_ROLE (governance)
    /// @param bank  partner bank account; receives BANK_ROLE and administers SUPPLIER_ROLE
    constructor(address admin, address bank) {
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(BANK_ROLE, bank);
        _setRoleAdmin(SUPPLIER_ROLE, BANK_ROLE);
    }
}
