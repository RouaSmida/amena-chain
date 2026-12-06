# AMENA Smart Contract Security Audit --- v1

**Review status:** High risk\
**Scope:** `AmenaRoleIds.sol`, `AmenaRoles.sol`, `AmenaProcurement.sol`,
and `AmenaPayments.sol`.

The audit is based on the supplied Solidity source code and the stated
business requirements. The review did not include contract execution,
Foundry/Hardhat testing, formal verification, or independent
verification of the installed OpenZeppelin 5.6.1 dependency.

## 1. Security findings

  -------------------------------------------------------------------------------------------------------------------------------------------------
  ID          Issue                 Severity    Location (contract.function)                Exploit scenario          Recommended fix
  ----------- --------------------- ----------- ------------------------------------------- ------------------------- -----------------------------
  AM-01       Role independence is  High        `AmenaRoles.constructor`,                   The role registry allows  Enforce role-separation
              not enforced                      `AmenaRoles.grantRole`,                     the same address to hold  rules. Prevent prohibited
                                                `AmenaProcurement.createOrder`,             NGO finance, supplier,    role combinations and require
                                                `AmenaProcurement.confirmDelivery`,         beneficiary               suppliers, beneficiary
                                                `AmenaProcurement.resolveDispute`           representative,           representatives and
                                                                                            controller and bank       controllers to be
                                                                                            roles. An administrator   independently authorized.
                                                                                            can grant itself          Consider a separate
                                                                                            `BANK_ROLE`, then use     governance-controlled
                                                                                            that role to grant itself identity registry.
                                                                                            `SUPPLIER_ROLE`. It can   
                                                                                            also grant itself other   
                                                                                            operational roles.        
                                                                                            Consequently, an insider  
                                                                                            can issue an order, act   
                                                                                            as supplier, confirm its  
                                                                                            own delivery and verify   
                                                                                            its own invoice.          

  AM-02       Different addresses   High        `AmenaPayments.approveAsTreasurer`,         The contract checks that  Introduce verified
              do not guarantee                  `AmenaPayments.approveAsController`         requester, treasurer and  organizational identities and
              different people                                                              controller have different enforce person-level
                                                                                            addresses. It cannot      separation off-chain or
                                                                                            establish that they       through an appropriately
                                                                                            belong to different       designed identity/attestation
                                                                                            individuals. One person   system. Address inequality
                                                                                            controlling multiple      alone is insufficient.
                                                                                            wallets can satisfy these 
                                                                                            checks.                   

  AM-03       Supplier suspension   Medium      `AmenaProcurement.submitDeliveryReceipt`,   A supplier accepts an     Define suspension semantics
              does not invalidate               `AmenaProcurement.submitInvoice`,           order while approved. The explicitly. If suspension
              ongoing                           `AmenaPayments.requestPayment`              bank subsequently revokes must prevent unsettled
              procurement/payment                                                           `SUPPLIER_ROLE`. The      payments, check current
              operations                                                                    supplier can nevertheless supplier authorization during
                                                                                            submit its delivery       receipt submission, invoice
                                                                                            receipt and invoice       submission and payment
                                                                                            because these functions   request. Consider freezing
                                                                                            do not check its current  existing unsettled orders
                                                                                            role. Payment can         when a supplier is suspended.
                                                                                            subsequently be requested 
                                                                                            and approved.             

  AM-04       Revoked beneficiary   Medium      `AmenaProcurement.confirmDelivery`          The representative is     Check that the representative
              representatives can                                                           authorized when the order still holds
              still confirm                                                                 is created. Later, the    `BENEFICIARY_REP_ROLE` when
              delivery                                                                      administrator revokes     confirming delivery.
                                                                                            their                     Alternatively, explicitly
                                                                                            `BENEFICIARY_REP_ROLE`.   document that authorization
                                                                                            The representative can    is permanently attached to an
                                                                                            nevertheless confirm      order once issued.
                                                                                            delivery because the      
                                                                                            function checks only      
                                                                                            whether `msg.sender`      
                                                                                            matches the stored        
                                                                                            representative address.   

  AM-05       Privileged            Medium      `AmenaRoles.constructor`, inherited         `DEFAULT_ADMIN_ROLE`      Ensure the administrator is a
              administrator has                 `AccessControl.grantRole`                   administers practically   properly governed multisig.
              unrestricted                                                                  every operational role,   Consider a timelock for
              operational                                                                   including `BANK_ROLE`,    sensitive role changes,
              role-management power                                                         `NGO_FINANCE_ROLE`,       restricted role-management
                                                                                            `TREASURER_ROLE` and      procedures and monitoring of
                                                                                            `CONTROLLER_ROLE`. A      `RoleGranted`/`RoleRevoked`
                                                                                            compromised administrator events.
                                                                                            can manufacture the role  
                                                                                            assignments needed to     
                                                                                            bypass intended           
                                                                                            organizational            
                                                                                            separation.               

  AM-06       Contract constructors Low         `AmenaRoles.constructor`,                   Incorrect or zero         Validate nonzero addresses
              do not validate                   `AmenaProcurement.constructor`,             addresses can permanently and, where appropriate,
              dependency addresses              `AmenaPayments.constructor`                 disable contract          verify that dependencies
                                                                                            functionality because     contain contract code. Also
                                                                                            dependency addresses are  verify deployment parameters
                                                                                            immutable. For example,   and contract relationships
                                                                                            deploying `AmenaPayments` before activation.
                                                                                            with an invalid           
                                                                                            procurement address       
                                                                                            causes payment requests   
                                                                                            to fail. Deploying        
                                                                                            `AmenaRoles` with a zero  
                                                                                            administrator can make    
                                                                                            future role               
                                                                                            administration            
                                                                                            impossible.               

  AM-07       Bank settlement       Info        `AmenaPayments.settlePayment`               Any account holding       This is consistent with the
              relies entirely on                                                            `BANK_ROLE` can mark an   stated architecture, where
              bank-role trust                                                               approved payment as       the partner bank performs the
                                                                                            settled by submitting an  real transfer. Maintain
                                                                                            arbitrary nonzero hash.   bank-side reconciliation,
                                                                                            The contract cannot       signed transfer references
                                                                                            independently establish   and independent audit
                                                                                            that the real TND         procedures.
                                                                                            transfer occurred.        
  -------------------------------------------------------------------------------------------------------------------------------------------------

## 2. Most important attack scenario

### AM-01 + AM-02: Insider manufacturing a delivery and payment

The central weakness is that the contracts do not guarantee
organizational independence.

1.  **Role manipulation:** An administrator grants itself `BANK_ROLE`,
    `SUPPLIER_ROLE`, `NGO_FINANCE_ROLE` and `BENEFICIARY_REP_ROLE`. It
    grants another wallet it controls `TREASURER_ROLE`.
2.  **Fake procurement:** The administrator creates a purchase order
    naming itself as supplier and beneficiary representative.
3.  **Fake delivery:** It accepts the order as supplier, submits an
    arbitrary nonzero delivery receipt hash, and confirms delivery as
    beneficiary representative.
4.  **Fake invoice:** It submits an arbitrary invoice hash as supplier
    and verifies it as NGO finance officer.
5.  **Payment request:** It requests payment. The second wallet approves
    it as treasurer. For an amount at or below 1,000 TND, controller
    approval is not required.
6.  **Settlement:** The administrator settles the payment using its
    `BANK_ROLE`.

**Result:** The workflow can reach settlement without genuine delivery
or independent confirmation, assuming the administrator can make the
described role assignments and control the relevant accounts.

This demonstrates why role membership and address inequality are
insufficient to guarantee organizational independence. The contract does
not verify the real-world identity of the people controlling the
wallets.

## 3. Checks performed and reported safe

  -----------------------------------------------------------------------
  Area                    Result                  Explanation
  ----------------------- ----------------------- -----------------------
  Payment amount source   Safe                    Payment amount and
                                                  supplier are copied
                                                  from the purchase
                                                  order, not supplied by
                                                  the payment requester.

  Payment threshold       Safe                    Controller approval is
                                                  required strictly above
                                                  1,000,000 millimes
                                                  (1,000 TND).

  Requester approval      Safe                    The requester cannot
                                                  approve their own
                                                  payment using the same
                                                  address.

  Treasurer/controller    Partially safe          The two approval
  separation                                      addresses must differ.
                                                  Person-level separation
                                                  remains unresolved.

  Duplicate payment       Safe                    `activePaymentOf`
  requests                                        prevents another active
                                                  payment request for the
                                                  same order.

  Duplicate settled       Safe                    The active payment
  payments                                        reference is not
                                                  deleted after
                                                  settlement, preventing
                                                  another request for
                                                  that order.

  Delivery workflow       Safe                    A delivery receipt must
                                                  be submitted before
                                                  confirmation or
                                                  dispute.

  Dispute resolution      Safe                    Only a controller can
                                                  resolve a disputed
                                                  receipt.

  Invoice workflow        Safe                    An invoice must be
                                                  submitted before it can
                                                  be verified or
                                                  rejected.

  Payment state machine   Safe                    Only requested payments
                                                  can be approved, and
                                                  only approved payments
                                                  can be settled.

  Bank settlement         Safe                    Only `BANK_ROLE` can
  authorization                                   settle payments.

  Rejection handling      Safe                    Rejected payments
                                                  release their active
                                                  order reference,
                                                  allowing a retry.

  Input validation        Mostly safe             Zero hashes, zero
                                                  amounts and invalid
                                                  order/payment IDs are
                                                  rejected where
                                                  appropriate.

  Integer arithmetic      Safe                    Solidity 0.8.28
                                                  provides checked
                                                  arithmetic. The
                                                  threshold conversion is
                                                  correct.

  Reentrancy              No apparent             There are no ETH
                          vulnerability           transfers or external
                                                  state-changing calls.
                                                  External dependency
                                                  interactions are
                                                  read-only calls.

  Transaction ordering    No direct vulnerability State transitions and
                          identified              approval checks prevent
                                                  straightforward
                                                  duplicate approvals and
                                                  settlement.

  Event coverage          Mostly safe             Important procurement
                                                  and payment transitions
                                                  emit events, including
                                                  approval, rejection and
                                                  settlement.
  -----------------------------------------------------------------------

## 4. Additional observations

### A. Auditor role is currently unused

`AUDITOR_ROLE` is defined but never referenced in the four contracts.

All order and payment getters are publicly accessible. This is not
necessarily a problem on a permissioned Besu network, but the intended
auditor permissions are not implemented.

### B. Document hashes do not establish authenticity

The contracts validate that hashes are nonzero, but cannot establish
whether the documents represent genuine delivery or invoices.

This is expected given the off-chain document architecture. The security
of this mechanism depends on independent verification and identity
controls.

### C. Rejected payments can be requested again

`rejectPayment()` deletes `activePaymentOf[orderId]`.

This allows another payment request for the same order. It does not
permit multiple successful settlements under the reviewed state machine.

This is reasonable if rejected payments are intended to be retried, but
it should be explicitly accepted as a business rule.

### D. Administrator governance

The comments mention that the target administrator should be a
governance multisig. That is important. A single deployer EOA holding
`DEFAULT_ADMIN_ROLE` would create a substantial centralization and
compromise risk.

## 5. Recommended remediation priority

  -----------------------------------------------------------------------
  Priority                            Action
  ----------------------------------- -----------------------------------
  1                                   Enforce independence between NGO,
                                      bank, supplier, beneficiary
                                      representative and controller
                                      identities.

  2                                   Introduce person-level identity
                                      separation for treasurer/controller
                                      approvals.

  3                                   Define and enforce supplier
                                      suspension behavior across existing
                                      orders and payments.

  4                                   Revalidate beneficiary
                                      representative authorization when
                                      confirming delivery.

  5                                   Protect administrative role
                                      management using multisig
                                      governance and potentially a
                                      timelock.

  6                                   Validate constructor addresses and
                                      deployment configuration.

  7                                   Establish bank settlement
                                      reconciliation and independent
                                      auditing procedures.
  -----------------------------------------------------------------------

## 6. Overall assessment

**Overall assessment: High risk.**

The main weakness is organizational independence, not Solidity
arithmetic or payment-state handling.

The payment state machine is reasonably structured, and the review did
not identify an obvious reentrancy vulnerability or a straightforward
way to duplicate a settled payment.

However, the current role architecture does not guarantee that the
supplier and beneficiary representative are independent, nor that
different approval addresses represent different people.

This undermines AMENA's fundamental business guarantee: paying suppliers
only after independently confirmed delivery.

**Recommendation:** Do not consider v1 production-ready until AM-01 and
AM-02 are addressed. These are more important than the lower-level
Solidity issues because they undermine the central purpose of the
procurement workflow.

## 7. Audit limitations

This is a source-code review, not a formal verification, penetration
test, or complete deployment audit. The actual governance configuration,
wallet ownership, bank integration and off-chain verification procedures
have not been independently examined.

The findings and "safe" assessments in this document should be
revalidated against the exact tagged v1 source files and tested with
adversarial unit/integration tests before being treated as a final
security assessment.
