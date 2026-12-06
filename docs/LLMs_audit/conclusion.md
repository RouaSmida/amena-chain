# Conclusion: AI audit tools vs our own audit

1. **Most real issues:** Copilot found the most, 6 of our 10 real findings (AUD-01, 02, 03, 04, 06, 07), ahead of ChatGPT and Gemini with 5 each.
2. **Copilot's edge:** it alone caught the role-registry mismatch (AUD-07) and the non-unique bank reference hash; its weaknesses were skipping the front-running check and over-rating two design notes as Medium.
3. **Gemini's edge:** it alone noticed the stuck-receipt liveness problem (AUD-13), though only as a side remark; it also had the one false alarm (A-03) and under-rated AUD-01 and AUD-03.
4. **ChatGPT's edge:** the clearest attack scenario and fixes, the only full coverage of admin-role risk (AUD-04), all 4 "no issue" areas correctly cleared, and unique extras such as the unused `AUDITOR_ROLE`; it over-rated "different addresses ≠ different people" as High.
5. **Complementarity:** together the three cover 7 of 10 real issues, and each caught something the others missed, but all three missed the last-admin lockout (AUD-05), NGO scoping (AUD-08) and hash salting (AUD-09).
6. **Versus our audit:** ours found all 10 and proved them with exploit tests on v1 and v2, while the tools only reviewed source and over-weighted collusion and off-chain trust; they did add useful extras we lack (bank hash uniqueness, unused auditor role, richer `OrderIssued`, retry-after-rejection rule).
7. **Takeaway:** use the tools as a cheap cross-check that reaches different angles, not as a substitute for tested, project-specific review.
