# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](http://keepachangelog.com/en/1.0.0/)
and this project adheres to [Semantic Versioning](http://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- A cart that holds the same product with a deposit (SGR) on more than one line is brought back to one line per product: the first line gets the quantity of all of them and the other lines are removed, in one update of the cart.

## [0.1.3] - 2026-12-07

### Fixed

- Move the cart button outside the `aria-hidden` trigger wrapper

## [0.1.2] - 2026-09-14

## [0.1.1] - 2026-05-28

## Fixed

- Group SLA totals from dockId instead of warehouseId in breakdown

## [0.1.0] - 2026-05-28

### Changed

- Updated minicart shipping/packaging calculation using delivery method breakdown.
- Switched cart manager app-settings fetch endpoint to `/auchan/v1/cart-manager/app-settings`.

## [0.0.1] - 2024-01-08
