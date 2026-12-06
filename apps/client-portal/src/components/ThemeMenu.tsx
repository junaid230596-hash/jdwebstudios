import { Icon, type IconName } from './icons';
import { Menu } from './overlay';
import { useTheme, type ThemePref } from './theme';

export function ThemeMenu() {
  const { pref, resolved, setPref } = useTheme();
  const opts: { v: ThemePref; label: string; icon: IconName }[] = [{ v: 'light', label: 'Light', icon: 'sun' }, { v: 'dark', label: 'Dark', icon: 'moon' }, { v: 'system', label: 'Match system', icon: 'monitor' }];
  return (
    <Menu label="Theme" trigger={({ props }) => <button type="button" className="icon-btn" aria-label={`Theme: ${pref === 'system' ? `system (${resolved})` : pref}. Change theme`} {...props}><Icon name={resolved === 'dark' ? 'moon' : 'sun'} /></button>}>
      {(close) => opts.map((o) => <button key={o.v} type="button" role="menuitemradio" aria-checked={pref === o.v} className="menu-item" onClick={() => { setPref(o.v); close(); }}><Icon name={o.icon} size={18} />{o.label}{pref === o.v && <Icon name="check" size={16} className="ml-auto" />}</button>)}
    </Menu>
  );
}
