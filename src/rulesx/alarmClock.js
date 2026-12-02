/**
 * Copyright (c) 2021 Florian Hotze
 *
 * This program and the accompanying materials are made available under the
 * terms of the Eclipse Public License 2.0 which is available at
 * http://www.eclipse.org/legal/epl-2.0
 *
 * SPDX-License-Identifier: EPL-2.0
 */

const { items, rules, time, triggers, log } = require('openhab');
const constants = require('../constants');
const { getBaseName } = require('../utils');

const DEFAULT_SWITCH_LABEL = 'Aktiviert';
const DEFAULT_TIME_LABEL = 'Zeit';
const DEFAULT_WEEKDAYS_LABELS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
const SWITCH_SUFFIX = '_Enabled';
const WEEKDAY_SUFFIXES = ['_MON', '_TUE', '_WED', '_THU', '_FRI', '_SAT', '_SUN'];
const TIME_SUFFIX = '_Time';
const DEFAULT_HOUR = 7;
const DEFAULT_MINUTE = 0;

const logger = log(`${constants.LOGGER_PREFIX}.rulesx.alarmClock`);

/**
 * Returns the names of all Items of an alarm clock.
 *
 * @private
 * @param {string} baseName base name of the alarm clock
 * @returns {{ alarm: string, days: string[], time: string }} names of the switch, weekday and time Items
 */
function _getItemNames (baseName) {
  return {
    alarm: baseName + SWITCH_SUFFIX,
    days: WEEKDAY_SUFFIXES.map(suffix => baseName + suffix),
    time: baseName + TIME_SUFFIX
  };
}

/**
 * Returns the default alarm time (07:00) as ZonedDateTime.
 *
 * @private
 * @returns {time.ZonedDateTime} the default alarm time
 */
function _getDefaultTime () {
  return time.toZDT().withHour(DEFAULT_HOUR).withMinute(DEFAULT_MINUTE).withSecond(0).withNano(0);
}

/**
 * Parses the state of a DateTime Item into a ZonedDateTime.
 *
 * @private
 * @param {string|null} value state of the DateTime Item
 * @returns {time.ZonedDateTime|null} the parsed time, or null if the value is not a valid time
 */
function _parseAlarmTime (value) {
  if (value === null || value === undefined) return null;
  try {
    return time.toZDT(value);
  } catch (error) {
    logger.debug('[_parseAlarmTime] could not parse {}: {}', value, error);
    return null;
  }
}

/**
 * Executes the alarm function if the alarm is switched on and the alarm is enabled for the current day.
 *
 * @private
 * @param {string} baseName base name of the alarm clock
 * @param {function} alarmFunc function to execute when the alarm fires
 * @param {import('openhab/types/rules/rules').EventObject} event the event of the DateTime trigger
 */
function _fireIfEnabled (baseName, alarmFunc, event) {
  const names = _getItemNames(baseName);
  logger.debug('[_fireIfEnabled] {} enabled={}, event keys={}', baseName, items.getItem(names.alarm).state, Object.keys(event).join(','));
  if (!items.getItem(names.alarm).boolState) {
    logger.debug('[_fireIfEnabled] not firing alarm clock {} because alarm is switched off.', baseName);
    return;
  }
  // dayOfWeek().value() is 1 for Monday to 7 for Sunday.
  const today = time.toZDT().dayOfWeek().value();
  if (!items.getItem(names.days[today - 1]).boolState) {
    logger.debug('[_fireIfEnabled] not firing alarm clock {} because alarm is not enabled for today.', baseName);
    return;
  }
  logger.info('[_fireIfEnabled] firing alarm clock {}', baseName);
  alarmFunc(event);
}

/**
 * Creates the alarm clock rule. It triggers daily at the alarm time, taken from the time Item, and on changes of the alarm Items:
 * - on the DateTime trigger, the alarm is fired if it is enabled for the current day (see {@link _fireIfEnabled}),
 * - on changes of an alarm Item, the new state is persisted.
 *
 * @private
 * @param {string} baseName base name of the alarm clock
 * @param {function} alarmFunc function to execute when the alarm fires
 * @param {string} persistenceServiceId ID of the persistence service used to persist the Item states
 */
function _createAlarmRule (baseName, alarmFunc, persistenceServiceId) {
  const names = _getItemNames(baseName);
  const stateChangeItems = [names.alarm, ...names.days, names.time];

  rules.JSRule({
    name: 'Alarm Clock ' + baseName,
    description: 'Fires the alarm clock daily at the alarm time if it is enabled for the current day, and persists its Items.',
    triggers: [
      triggers.DateTimeTrigger(names.time, true),
      ...stateChangeItems.map(itemName => triggers.ItemStateChangeTrigger(itemName))
    ],
    execute: (event) => {
      logger.debug('[_createAlarmRule::execute] {} triggerType={}, itemName={}, oldState={}, newState={}', baseName, event.triggerType, event.itemName, event.oldState, event.newState);
      if (event.triggerType === 'DateTimeTrigger') {
        _fireIfEnabled(baseName, alarmFunc, event);
        return;
      }
      if (event.triggerType === 'ItemStateChangeTrigger') {
        const changedItem = items.getItem(event.itemName);
        logger.debug('[_createAlarmRule::execute] persisting {} with {}: state={}, newState={}', event.itemName, persistenceServiceId, changedItem.state, event.newState);
        try {
          // @ts-expect-error wrong type defs in openhab-js
          changedItem.persistence.persist(persistenceServiceId);
          logger.debug('[_createAlarmRule::execute] persist() returned for {}', event.itemName);
        } catch (error) {
          logger.debug('[_createAlarmRule::execute] persist() failed for {}: {}', event.itemName, error);
        }
      }
    },
    id: ('alarm-clock-for-' + baseName).replace(/[:_]/g, '-').toLowerCase(),
    tags: [constants.RULE_TAG, 'createAlarmClock', 'Schedule']
  });
}

/**
 * Provides the Items of an alarm clock that do not exist yet and adds them to the group Item.
 *
 * @private
 * @param {string} groupItemName name of the group Item
 * @param {string} baseName base name of the alarm clock
 * @param {string} switchLabel label of the alarm switch Item
 * @param {string[]} weekdaysLabels labels of the weekday Items, starting with Monday
 * @param {string} timeLabel label of the alarm time Item
 */
function _provideItems (groupItemName, baseName, switchLabel, weekdaysLabels, timeLabel) {
  const names = _getItemNames(baseName);
  /**
   * @param {import('openhab/types/items/items').ItemConfig} itemConfig
   */
  const createItem = (itemConfig) => {
    if (items.getItem(itemConfig.name, true) !== null) {
      logger.debug('[_provideItems] Item {} already exists, skipping', itemConfig.name);
      return;
    }
    try {
      items.addItem(itemConfig);
    } catch (error) {
      logger.warn('[_provideItems] failed to create Item {}: {}', itemConfig.name, error);
    }
  };

  createItem({ type: 'Switch', name: names.alarm, label: switchLabel, category: 'time', groups: [groupItemName], tags: ['Enabled'] });
  names.days.forEach((dayItemName, index) => {
    createItem({ type: 'Switch', name: dayItemName, label: weekdaysLabels[index], category: 'switch', groups: [groupItemName], tags: ['Timestamp'] });
  });
  createItem({ type: 'DateTime', name: names.time, label: timeLabel, category: 'time', groups: [groupItemName], tags: ['Timestamp'] });
}

/**
 * Restores the states of all alarm clock Items from the persistence service, if a persisted state exists.
 * Items without a persisted state and without a (valid) state get their default state: OFF for switches, 07:00 for the time.
 *
 * @private
 * @param {string} baseName base name of the alarm clock
 * @param {string} persistenceServiceId ID of the persistence service to restore from
 */
function _restoreStates (baseName, persistenceServiceId) {
  const names = _getItemNames(baseName);

  const restoreSwitch = (itemName) => {
    const item = items.getItem(itemName, true);
    logger.debug('[_restoreStates] {} item found={}, isInitialized={}', itemName, item !== null, item !== null && item.isInitialized);
    if (item === null || item.isInitialized) return;
    const persisted = item.persistence.persistedState(time.toZDT(), persistenceServiceId);
    const value = (persisted !== null && persisted.state !== null) ? persisted.state : 'OFF';
    logger.debug('[_restoreStates] {} persisted={}, posting {}', itemName, persisted === null ? 'null' : persisted.state, value);
    item.postUpdate(value);
  };
  restoreSwitch(names.alarm);
  names.days.forEach(dayItemName => restoreSwitch(dayItemName));

  const timeItem = items.getItem(names.time, true);
  if (timeItem === null) return;
  if (timeItem.isInitialized) {
    const current = _parseAlarmTime(timeItem.state);
    logger.debug('[_restoreStates] {} already initialized with {}, valid={}', names.time, timeItem.state, current !== null);
    if (current === null) timeItem.postUpdate(_getDefaultTime());
    return;
  }
  const persisted = timeItem.persistence.persistedState(time.toZDT(), persistenceServiceId);
  const persistedValue = (persisted !== null && persisted.state !== null) ? persisted.state : null;
  const restored = _parseAlarmTime(persistedValue);
  const value = restored ?? _getDefaultTime();
  logger.debug('[_restoreStates] {} persisted={}, posting {}', names.time, persistedValue, value);
  timeItem.postUpdate(value);
}

/**
 * Creates an alarm clock configurable over Items, therefore compatible with Sitemaps.
 *
 * Provides the Items of the alarm clock, if they do not exist yet, and adds them to the group Item:
 * - a Switch named `<base>_Enabled` to enable or disable the alarm,
 * - a Switch for each weekday, named `<base>_MON` to `<base>_SUN`,
 * - a DateTime Item named `<base>_Time` for the alarm time.
 *
 * `<base` is derived from the group name and removes the leading `g` (if any).
 * **Note:** The provided Items are bound to the lifecycle of script creating them. If the script is removed, the Items are removed as well.
 *
 * The states of these Items are restored from the persistence service on creation and persisted on every change.
 *
 * @example
 * rulesx.createAlarmClock('gAlarm1', data => { console.log('Alarm 1 fired.'); }, 'mapdb');
 *
 * @memberof rulesx
 * @param {string} groupItemName name of the group Item that contains the alarm clock Items
 * @param {function} alarmFunc function to execute when the alarm clock fires
 * @param {string} persistenceServiceId ID of the persistence service used to persist and restore the Item states
 * @param {string} [switchLabel='Aktiviert'] label of the switch Item that enables or disables the alarm
 * @param {string[]} [weekdaysLabels=['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag']] labels of the weekday Items, starting with Monday
 * @param {string} [timeLabel='Zeit'] label of the DateTime Item that contains the alarm time
 */
function createAlarmClock (groupItemName, alarmFunc, persistenceServiceId, switchLabel = DEFAULT_SWITCH_LABEL, weekdaysLabels = DEFAULT_WEEKDAYS_LABELS, timeLabel = DEFAULT_TIME_LABEL) {
  const baseName = getBaseName(groupItemName);
  logger.debug('[createAlarmClock] creating alarm clock for group={}, base={}, persistence={}', groupItemName, baseName, persistenceServiceId);

  _provideItems(groupItemName, baseName, switchLabel, weekdaysLabels, timeLabel);
  _restoreStates(baseName, persistenceServiceId);
  _createAlarmRule(baseName, alarmFunc, persistenceServiceId);
}

module.exports = {
  createAlarmClock
};
