import { Switch } from '@/components/ui';
import { ListEditor, ServerRow, SettingText } from './parts';

/** Server-wide basics admins can change in the app. */
export function General() {
  return (
    <>
      <ServerRow<string> k="name" title="Site name" htmlFor="srv-name">
        {({ value, save, error }) => <SettingText id="srv-name" label="Site name" value={value ?? ''} onSave={save} invalid={!!error} width={260} />}
      </ServerRow>
      <ServerRow<string | null> k="contact_email" title="Contact email" hint="Shown on the sign-in page so people know who to ask for a new password, while email sending isn't set up." htmlFor="srv-contact">
        {({ value, save, error }) => <SettingText id="srv-contact" label="Contact email" type="email" placeholder="name@example.com" value={value ?? ''} onSave={save} invalid={!!error} width={260} />}
      </ServerRow>
      <ServerRow<boolean> k="allow_broken_uploads" title="Keep broken images" hint="Add an image even when some of its processing fails, instead of refusing it.">
        {({ value, save }) => <Switch aria-label="Keep broken images" checked={!!value} onChange={(v) => void save(v)} />}
      </ServerRow>
      <ServerRow<string[] | null> k="webhooks" title="Webhooks" hint="Addresses that get a POST with the change whenever an item, tag or folder changes.">
        {({ value, save }) => <ListEditor label="Webhook address" placeholder="https://…" addLabel="Add address" value={value ?? []} onSave={save} />}
      </ServerRow>
    </>
  );
}
