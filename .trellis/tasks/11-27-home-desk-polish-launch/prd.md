# Desk home phase 5: polish and launch

## Goal

Finish the experience and ship it. Parent: `11-27-home-desk`; plan: `docs/home-desk-plan.md` §5, §8.4 and §10 (phase 5).

## Requirements

- Full transition: the sticker peels, the camera dives into the object, the work page appears; a shorter rhythm for returning visitors.
- Real-device performance work against the budgets: texture compression, chunking, idle frame-rate reduction, low-end fallback.
- Accessibility pass: screen-reader copy, focus rings, reduced-motion review.
- Final copy in both languages; first-visit hint.
- Update `DESIGN.md` and the frontend specs for the new home page; rewrite home page tests.
- Full adversarial review with Codex; fixes; PR from `feat-home-desk` to `main`.

## Acceptance Criteria

- [ ] Budgets in `docs/home-desk-plan.md` §8.4 are met on a mid-range phone and a desktop.
- [ ] Every work is reachable; a complete walkthrough passes on a phone and a desktop.
- [ ] CI passes and the PR is merged by the owner.
