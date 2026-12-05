// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title AmenaRoleIds
/// @notice Role identifiers shared by the AMENA contracts (keccak256 of the role name).
library AmenaRoleIds {
    bytes32 internal constant NGO_FINANCE_ROLE = keccak256("NGO_FINANCE_ROLE");
    bytes32 internal constant TREASURER_ROLE = keccak256("TREASURER_ROLE");
    bytes32 internal constant BANK_ROLE = keccak256("BANK_ROLE");
    bytes32 internal constant CONTROLLER_ROLE = keccak256("CONTROLLER_ROLE");
    bytes32 internal constant SUPPLIER_ROLE = keccak256("SUPPLIER_ROLE");
    bytes32 internal constant BENEFICIARY_REP_ROLE = keccak256("BENEFICIARY_REP_ROLE");
    bytes32 internal constant AUDITOR_ROLE = keccak256("AUDITOR_ROLE");
}
