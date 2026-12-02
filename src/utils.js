/**
 * Copyright (c) 2026 Florian Hotze
 *
 * This program and the accompanying materials are made available under the
 * terms of the Eclipse Public License 2.0 which is available at
 * http://www.eclipse.org/legal/epl-2.0
 *
 * SPDX-License-Identifier: EPL-2.0
 */

/**
 * Internal utilities shared across the library.
 * These functions are not part of the public API.
 * @private
 */

/**
 * Derives the base name of Items from the name of a group Item.
 * A leading `g` followed by an uppercase letter is removed, e.g. `gAlarm1` becomes `Alarm1`.
 *
 * @private
 * @param {string} groupItemName name of the group Item
 * @returns {string} base name used for the Items derived from the group
 */
function getBaseName (groupItemName) {
  return groupItemName.replace(/^g(?=[A-Z])/, '');
}

module.exports = {
  getBaseName
};
