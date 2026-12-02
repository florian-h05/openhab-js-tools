jest.mock('openhab', () => {
  const mockItems = new Map();
  let mockToday = 1; // 1 = Monday ... 7 = Sunday

  class MockZonedDateTime {
    constructor (hour, minute) {
      this.h = hour;
      this.m = minute;
    }

    withHour (hour) { return new MockZonedDateTime(hour, this.m); }
    withMinute (minute) { return new MockZonedDateTime(this.h, minute); }
    withSecond () { return this; }
    withNano () { return this; }
    hour () { return this.h; }
    minute () { return this.m; }
    dayOfWeek () { return { value: () => mockToday }; }
    toString () { return `2026-12-01T${String(this.h).padStart(2, '0')}:${String(this.m).padStart(2, '0')}:00.000+01:00`; }
  }

  return {
    __mockItems: mockItems,
    __setToday: (day) => { mockToday = day; },
    items: {
      getItem: jest.fn((name, nullIfMissing) => {
        if (mockItems.has(name)) return mockItems.get(name);
        if (nullIfMissing) return null;
        throw new Error(`Item ${name} not found`);
      }),
      addItem: jest.fn((config) => {
        if (mockItems.has(config.name)) throw new Error('already exists');
        const item = {
          name: config.name,
          type: config.type,
          label: config.label,
          groups: config.groups,
          tags: config.tags,
          state: 'NULL',
          get isInitialized () { return this.state !== 'NULL'; },
          get boolState () { return this.state === 'ON'; },
          postUpdate: jest.fn(function (state) { this.state = String(state); }),
          sendCommand: jest.fn(),
          persistence: {
            persist: jest.fn(),
            persistedState: jest.fn(() => null)
          }
        };
        mockItems.set(config.name, item);
        return item;
      })
    },
    rules: {
      JSRule: jest.fn()
    },
    time: {
      toZDT: jest.fn((when) => {
        if (when === undefined) return new MockZonedDateTime(12, 0);
        const match = /T(\d{2}):(\d{2})/.exec(String(when));
        if (!match) throw new Error('Invalid date');
        return new MockZonedDateTime(parseInt(match[1]), parseInt(match[2]));
      })
    },
    log: jest.fn(() => ({ trace: jest.fn(), debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() })),
    triggers: {
      DateTimeTrigger: jest.fn((itemName, timeOnly) => ({ type: 'DateTimeTrigger', itemName, timeOnly })),
      ItemStateChangeTrigger: jest.fn(itemName => ({ type: 'ItemStateChangeTrigger', itemName }))
    }
  };
});

const openhab = require('openhab');
const { createAlarmClock } = require('../../src/rulesx/alarmClock');

/**
 * Returns the most recently created rule with the given name.
 */
const lastRule = (name) => openhab.rules.JSRule.mock.calls.map(call => call[0]).filter(rule => rule.name === name).pop();

describe('createAlarmClock', () => {
  beforeEach(() => {
    openhab.__mockItems.clear();
    openhab.__setToday(1);
  });

  describe('item creation', () => {
    test('removes a leading g from the group name for the base name', () => {
      createAlarmClock('gAlarm1', () => {}, 'mapdb');
      const names = openhab.items.addItem.mock.calls.map(call => call[0].name);
      expect(names).toEqual(expect.arrayContaining([
        'Alarm1_Enabled', 'Alarm1_MON', 'Alarm1_TUE', 'Alarm1_WED', 'Alarm1_THU', 'Alarm1_FRI', 'Alarm1_SAT', 'Alarm1_SUN', 'Alarm1_Time'
      ]));
    });

    test('keeps group names without a g prefix followed by uppercase letter', () => {
      createAlarmClock('gate', () => {}, 'mapdb');
      const names = openhab.items.addItem.mock.calls.map(call => call[0].name);
      expect(names).toContain('gate_Enabled');
      expect(names).toContain('gate_Time');
    });

    test('creates Switch Items for the alarm and weekdays and a DateTime Item for the time, all in the group', () => {
      createAlarmClock('gAlarm1', () => {}, 'mapdb');
      const configs = openhab.items.addItem.mock.calls.map(call => call[0]);
      expect(configs.find(config => config.name === 'Alarm1_Enabled')).toMatchObject({ type: 'Switch', groups: ['gAlarm1'] });
      expect(configs.filter(config => config.type === 'Switch')).toHaveLength(8);
      expect(configs.find(config => config.name === 'Alarm1_Time')).toMatchObject({ type: 'DateTime', groups: ['gAlarm1'] });
    });

    test('uses the default labels', () => {
      createAlarmClock('gAlarm1', () => {}, 'mapdb');
      const configs = openhab.items.addItem.mock.calls.map(call => call[0]);
      expect(configs.find(config => config.name === 'Alarm1_Enabled').label).toBe('Aktiviert');
      expect(configs.find(config => config.name === 'Alarm1_FRI').label).toBe('Freitag');
      expect(configs.find(config => config.name === 'Alarm1_Time').label).toBe('Zeit');
    });

    test('uses the given labels', () => {
      createAlarmClock('gAlarm1', () => {}, 'mapdb', 'Enabled', ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], 'Time');
      const configs = openhab.items.addItem.mock.calls.map(call => call[0]);
      expect(configs.find(config => config.name === 'Alarm1_Enabled').label).toBe('Enabled');
      expect(configs.find(config => config.name === 'Alarm1_FRI').label).toBe('Fri');
      expect(configs.find(config => config.name === 'Alarm1_Time').label).toBe('Time');
    });

    test('initializes uninitialized Items with defaults', () => {
      createAlarmClock('gAlarm1', () => {}, 'mapdb');
      expect(openhab.items.getItem('Alarm1_Enabled').state).toBe('OFF');
      expect(openhab.items.getItem('Alarm1_MON').state).toBe('OFF');
      expect(openhab.items.getItem('Alarm1_Time').state).toBe('2026-12-01T07:00:00.000+01:00');
    });
  });

  describe('persistence', () => {
    test('restores persisted states from the given service', () => {
      createAlarmClock('gAlarm1', () => {}, 'mapdb');
      const item = openhab.items.getItem('Alarm1_Time');
      expect(item.persistence.persistedState).toHaveBeenCalledWith(expect.anything(), 'mapdb');
    });

    test('restores the persisted alarm time and keeps it', () => {
      openhab.items.addItem({ type: 'DateTime', name: 'Alarm1_Time', groups: [] });
      openhab.items.getItem('Alarm1_Time').persistence.persistedState.mockReturnValue({ state: '2026-12-01T06:30:00.000+0100' });
      createAlarmClock('gAlarm1', () => {}, 'mapdb');
      expect(openhab.items.getItem('Alarm1_Time').state).toBe('2026-12-01T06:30:00.000+01:00');
    });

    test('uses the restored state instead of the default', () => {
      // Pre-create the Item so that persistedState can be stubbed before createAlarmClock runs.
      openhab.items.addItem({ type: 'Switch', name: 'Alarm1_Enabled', groups: [] });
      openhab.items.getItem('Alarm1_Enabled').persistence.persistedState.mockReturnValue({ state: 'ON' });
      createAlarmClock('gAlarm1', () => {}, 'mapdb');
      expect(openhab.items.getItem('Alarm1_Enabled').state).toBe('ON');
    });

    test('does not restore Items that already have a state', () => {
      openhab.items.addItem({ type: 'Switch', name: 'Alarm1_Enabled', groups: [] });
      openhab.items.getItem('Alarm1_Enabled').state = 'ON';
      openhab.items.getItem('Alarm1_Enabled').persistence.persistedState.mockReturnValue({ state: 'OFF' });
      createAlarmClock('gAlarm1', () => {}, 'mapdb');
      expect(openhab.items.getItem('Alarm1_Enabled').state).toBe('ON');
      expect(openhab.items.getItem('Alarm1_Enabled').persistence.persistedState).not.toHaveBeenCalled();
    });

    test('persists the changed Item with the given service', () => {
      createAlarmClock('gAlarm1', () => {}, 'mapdb');
      lastRule('Alarm Clock Alarm1').execute({ triggerType: 'ItemStateChangeTrigger', itemName: 'Alarm1_MON', oldState: 'OFF', newState: 'ON' });
      expect(openhab.items.getItem('Alarm1_MON').persistence.persist).toHaveBeenCalledWith('mapdb');
    });
  });

  describe('alarm rule', () => {
    test('creates a single rule', () => {
      createAlarmClock('gAlarm1', () => {}, 'mapdb');
      expect(openhab.rules.JSRule).toHaveBeenCalledTimes(1);
      expect(openhab.rules.JSRule.mock.calls[0][0]).toMatchObject({ name: 'Alarm Clock Alarm1', id: 'alarm-clock-for-alarm1' });
    });

    test('triggers on the time portion of the time Item', () => {
      createAlarmClock('gAlarm1', () => {}, 'mapdb');
      expect(lastRule('Alarm Clock Alarm1').triggers[0]).toEqual({ type: 'DateTimeTrigger', itemName: 'Alarm1_Time', timeOnly: true });
    });

    test('listens to state changes of all Items', () => {
      createAlarmClock('gAlarm1', () => {}, 'mapdb');
      const changed = lastRule('Alarm Clock Alarm1').triggers.slice(1).map(trigger => trigger.itemName);
      expect(changed).toEqual(['Alarm1_Enabled', 'Alarm1_MON', 'Alarm1_TUE', 'Alarm1_WED', 'Alarm1_THU', 'Alarm1_FRI', 'Alarm1_SAT', 'Alarm1_SUN', 'Alarm1_Time']);
    });

    test('does not fire the alarm when the alarm is switched on during the day', () => {
      const alarmFunc = jest.fn();
      createAlarmClock('gAlarm1', alarmFunc, 'mapdb');
      openhab.items.getItem('Alarm1_MON').state = 'ON';
      openhab.items.getItem('Alarm1_Enabled').state = 'ON';
      openhab.__setToday(1);
      // Enabling the alarm sends a state change event, not a timer event.
      lastRule('Alarm Clock Alarm1').execute({ triggerType: 'ItemStateChangeTrigger', itemName: 'Alarm1_Enabled', oldState: 'OFF', newState: 'ON' });
      expect(alarmFunc).not.toHaveBeenCalled();
      expect(openhab.items.getItem('Alarm1_Enabled').persistence.persist).toHaveBeenCalledWith('mapdb');
    });

    test('only fires for DateTimeTrigger events', () => {
      const alarmFunc = jest.fn();
      createAlarmClock('gAlarm1', alarmFunc, 'mapdb');
      openhab.items.getItem('Alarm1_Enabled').state = 'ON';
      openhab.items.getItem('Alarm1_MON').state = 'ON';
      openhab.__setToday(1);
      lastRule('Alarm Clock Alarm1').execute({ triggerType: 'ItemCommandTrigger', itemName: 'Alarm1_Enabled' });
      lastRule('Alarm Clock Alarm1').execute({});
      expect(alarmFunc).not.toHaveBeenCalled();
    });

    test('does not re-create the rule when the time Item changes', () => {
      const alarmFunc = jest.fn();
      createAlarmClock('gAlarm1', alarmFunc, 'mapdb');
      openhab.items.getItem('Alarm1_Time').state = '2026-12-01T06:30:00+01:00';
      openhab.items.getItem('Alarm1_Enabled').state = 'ON';
      openhab.items.getItem('Alarm1_MON').state = 'ON';
      lastRule('Alarm Clock Alarm1').execute({ triggerType: 'ItemStateChangeTrigger', itemName: 'Alarm1_Time', oldState: '2026-12-01T07:00:00+01:00', newState: '2026-12-01T06:30:00+01:00' });
      expect(openhab.rules.JSRule).toHaveBeenCalledTimes(1);
      expect(openhab.items.getItem('Alarm1_Time').persistence.persist).toHaveBeenCalledWith('mapdb');
      expect(alarmFunc).not.toHaveBeenCalled();
    });

    test('initializes an invalid time with the default time', () => {
      openhab.items.addItem({ type: 'DateTime', name: 'Alarm1_Time', groups: [] });
      openhab.items.getItem('Alarm1_Time').state = 'garbage';
      createAlarmClock('gAlarm1', () => {}, 'mapdb');
      expect(openhab.items.getItem('Alarm1_Time').state).toBe('2026-12-01T07:00:00.000+01:00');
    });

    test('fires the alarm function when the alarm is on and enabled for the current day', () => {
      const alarmFunc = jest.fn();
      createAlarmClock('gAlarm1', alarmFunc, 'mapdb');
      openhab.items.getItem('Alarm1_Enabled').state = 'ON';
      openhab.items.getItem('Alarm1_MON').state = 'ON';
      openhab.__setToday(1);
      const event = { triggerType: 'DateTimeTrigger', source: 'timer' };
      lastRule('Alarm Clock Alarm1').execute(event);
      expect(alarmFunc).toHaveBeenCalledWith(event);
    });

    test('does not fire the alarm on a day that is not enabled', () => {
      const alarmFunc = jest.fn();
      createAlarmClock('gAlarm1', alarmFunc, 'mapdb');
      openhab.items.getItem('Alarm1_Enabled').state = 'ON';
      openhab.items.getItem('Alarm1_MON').state = 'ON';
      openhab.__setToday(2); // Tuesday
      lastRule('Alarm Clock Alarm1').execute({ triggerType: 'DateTimeTrigger' });
      expect(alarmFunc).not.toHaveBeenCalled();
    });

    test('uses Sunday for day 7', () => {
      const alarmFunc = jest.fn();
      createAlarmClock('gAlarm1', alarmFunc, 'mapdb');
      openhab.items.getItem('Alarm1_Enabled').state = 'ON';
      openhab.items.getItem('Alarm1_SUN').state = 'ON';
      openhab.__setToday(7);
      lastRule('Alarm Clock Alarm1').execute({ triggerType: 'DateTimeTrigger' });
      expect(alarmFunc).toHaveBeenCalledTimes(1);
    });

    test('does not fire the alarm when the alarm is switched off', () => {
      const alarmFunc = jest.fn();
      createAlarmClock('gAlarm1', alarmFunc, 'mapdb');
      openhab.items.getItem('Alarm1_Enabled').state = 'OFF';
      openhab.items.getItem('Alarm1_MON').state = 'ON';
      lastRule('Alarm Clock Alarm1').execute({ triggerType: 'DateTimeTrigger' });
      expect(alarmFunc).not.toHaveBeenCalled();
    });
  });
});
