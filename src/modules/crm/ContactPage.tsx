import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AvatarWithName } from "@/components/AvatarWithName";
import { useAppToast } from "@/components/AppToast";
import { ContactIdentityBlock, DetailField, DetailTagList } from "@/components/ContactDetails";
import { DataTable, type DataTableColumn } from "@/components/DataTable";
import { EmptyState } from "@/components/EmptyState";
import { AppIcons } from "@/components/icons";
import { LoadingButton } from "@/components/LoadingButton";
import { SearchInput } from "@/components/SearchInput";
import { SectionCard } from "@/components/SectionCard";
import { SectionHeader } from "@/components/SectionLayout";
import { StandardDialog } from "@/components/StandardDialog";
import { StatusBadge } from "@/components/StatusBadge";
import { TableActions } from "@/components/TableActions";
import { UserAvatar } from "@/components/UserAvatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useMockSubmit } from "@/hooks/useMockSubmit";
import {
  contacts,
  agents,
  conversationHistory,
  conversationHistoryMessages,
  tagOptions,
  type ContactRecord,
  type ConversationHistoryRecord,
} from "@/modules/crm/crm.data";

const customAttributeFields = ["City", "Requirement", "Budget", "Customer Type", "Lead Stage"] as const;
const rowsPerPage = 20;
const lastInteractionOptions = ["All Time", "Today", "Yesterday", "Last 7 days", "Last 30 days"] as const;
const emailFilterOptions = ["All", "Has Email", "Missing Email"] as const;

type ContactFormState = {
  customAttributes: Record<string, string>;
  email: string;
  name: string;
  phone: string;
  tagToAdd: string;
  tags: string[];
};

type ContactFormErrors = Partial<Record<"email" | "name" | "phone", string>>;

type ContactFilters = {
  customAttribute: string;
  email: (typeof emailFilterOptions)[number];
  labels: string[];
  lastInteraction: (typeof lastInteractionOptions)[number];
};

const defaultContactFilters: ContactFilters = {
  customAttribute: "All Attributes",
  email: "All",
  labels: [],
  lastInteraction: "All Time",
};

export function ContactPage() {
  const [contactRows, setContactRows] = useState<ContactRecord[]>(contacts);
  const [availableTags, setAvailableTags] = useState(tagOptions);
  const [searchQuery, setSearchQuery] = useState("");
  const [filters, setFilters] = useState<ContactFilters>(defaultContactFilters);
  const [draftFilters, setDraftFilters] = useState<ContactFilters>(defaultContactFilters);
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [addContactOpen, setAddContactOpen] = useState(false);
  const [viewContact, setViewContact] = useState<ContactRecord | null>(null);
  const [editContact, setEditContact] = useState<ContactRecord | null>(null);
  const [contactForm, setContactForm] = useState<ContactFormState>(() => createContactFormState());
  const [contactFormErrors, setContactFormErrors] = useState<ContactFormErrors>({});
  const [historyContact, setHistoryContact] = useState<ContactRecord | null>(null);
  const [timelineConversation, setTimelineConversation] = useState<ConversationHistoryRecord | null>(null);
  const toast = useAppToast();
  const activeFilterCount = getActiveFilterCount(filters);

  const filteredContacts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const searchedContacts = query
      ? contactRows.filter((contact) =>
        [contact.name, contact.phone, contact.email, contact.tags.join(" ")]
        .join(" ")
        .toLowerCase()
        .includes(query),
      )
      : contactRows;

    return searchedContacts.filter((contact) => {
      const matchesLabels =
        !filters.labels.length || filters.labels.every((label) => contact.tags.includes(label));
      const hasEmail = Boolean(contact.email && contact.email !== "Not available");
      const matchesEmail =
        filters.email === "All" ||
        (filters.email === "Has Email" ? hasEmail : !hasEmail);
      const matchesLastInteraction =
        filters.lastInteraction === "All Time" ||
        contact.lastInteraction === filters.lastInteraction ||
        (filters.lastInteraction === "Last 7 days" &&
          !["Older", "Last 30 days"].includes(contact.lastInteraction)) ||
        filters.lastInteraction === "Last 30 days";
      const matchesCustomAttribute =
        filters.customAttribute === "All Attributes" ||
        Boolean(contact.customAttributes[filters.customAttribute]);

      return matchesLabels && matchesEmail && matchesLastInteraction && matchesCustomAttribute;
    });
  }, [contactRows, filters, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredContacts.length / rowsPerPage));
  const pageStart = (currentPage - 1) * rowsPerPage;
  const pageEnd = Math.min(pageStart + rowsPerPage, filteredContacts.length);
  const visibleContacts = filteredContacts.slice(pageStart, pageEnd);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const openViewProfile = (contact: ContactRecord) => {
    setViewContact(contact);
  };

  const openEditContact = (contact: ContactRecord) => {
    setContactForm(createContactFormState(contact));
    setContactFormErrors({});
    setEditContact(contact);
  };

  const openAddContact = () => {
    setContactForm(createContactFormState());
    setContactFormErrors({});
    setAddContactOpen(true);
  };

  const openConversationHistory = (contact: ContactRecord) => {
    setTimelineConversation(null);
    setHistoryContact(contact);
  };

  const validateContactForm = (mode: "add" | "edit") => {
    const nextErrors: ContactFormErrors = {};
    const name = contactForm.name.trim();
    const phone = contactForm.phone.trim();
    const email = contactForm.email.trim();

    if (!name) {
      nextErrors.name = "Contact name is required.";
    }

    if (!phone) {
      nextErrors.phone = "Phone number is required.";
    }

    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      nextErrors.email = "Enter a valid email address.";
    }

    const duplicatePhone = contactRows.some((contact) =>
      normalizePhone(contact.phone) === normalizePhone(phone) &&
      (mode === "add" || contact.id !== editContact?.id),
    );

    if (phone && duplicatePhone) {
      nextErrors.phone = "A contact with this phone number already exists.";
    }

    setContactFormErrors(nextErrors);
    return !Object.keys(nextErrors).length;
  };

  const createContact = () => {
    if (!validateContactForm("add")) {
      return;
    }

    const name = contactForm.name.trim();
    const nextContact: ContactRecord = {
      avatarUrl: undefined,
      customAttributes: contactForm.customAttributes,
      email: contactForm.email.trim() || "Not available",
      historySummary: "No conversation history yet.",
      id: `contact-local-${Date.now()}`,
      initials: getInitials(name),
      lastInteraction: "Today",
      name,
      phone: contactForm.phone.trim(),
      tags: contactForm.tags,
    };

    setContactRows((currentContacts) => [nextContact, ...currentContacts]);
    setAddContactOpen(false);
    setCurrentPage(1);
    toast.success("Contact created.");
  };

  const saveContactChanges = () => {
    if (!editContact || !validateContactForm("edit")) {
      return;
    }

    const nextContact: ContactRecord = {
      ...editContact,
      customAttributes: contactForm.customAttributes,
      email: contactForm.email.trim() || "Not available",
      name: contactForm.name.trim() || editContact.name,
      phone: contactForm.phone.trim() || editContact.phone,
      tags: contactForm.tags,
      initials: getInitials(contactForm.name.trim() || editContact.name),
    };

    setContactRows((currentContacts) =>
      currentContacts.map((contact) => (contact.id === editContact.id ? nextContact : contact)),
    );
    setEditContact(null);
    toast.success("Contact updated.");
  };

  const addTagToForm = () => {
    const nextTag = normalizeTagName(contactForm.tagToAdd);

    if (!nextTag || hasTag(contactForm.tags, nextTag)) {
      return;
    }

    setAvailableTags((currentTags) =>
      hasTag(currentTags, nextTag) ? currentTags : [...currentTags, nextTag],
    );
    setContactForm((currentForm) => ({
      ...currentForm,
      tagToAdd: "",
      tags: [...currentForm.tags, nextTag],
    }));
  };

  const removeTagFromForm = (tag: string) => {
    setContactForm((currentForm) => ({
      ...currentForm,
      tags: currentForm.tags.filter((item) => item !== tag),
    }));
  };

  const resetFilters = () => {
    setFilters(defaultContactFilters);
    setDraftFilters(defaultContactFilters);
    setSearchQuery("");
    setCurrentPage(1);
  };

  const contactColumns: DataTableColumn<ContactRecord>[] = [
    {
      key: "contact",
      header: "Contact",
      cell: (row) => (
        <div className="flex items-center gap-3">
          <UserAvatar compact initials={row.initials} name={row.name} />
          <div>
            <p className="text-sm font-semibold text-foreground">{row.name}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{row.phone}</p>
          </div>
        </div>
      ),
    },
    { key: "email", header: "Email", cell: (row) => row.email },
    {
      key: "tags",
      header: "Tags",
      cell: (row) => <DetailTagList tags={row.tags} />,
    },
    { key: "lastInteraction", header: "Last Interaction", cell: (row) => row.lastInteraction },
    {
      key: "action",
      header: "Action",
      cell: (row) => (
        <TableActions
          actions={[
            { icon: AppIcons.view, label: "View profile", onClick: () => openViewProfile(row) },
            {
              icon: AppIcons.messageText,
              label: "View conversation history",
              onClick: () => openConversationHistory(row),
            },
            { icon: AppIcons.edit, label: "Edit contact", onClick: () => openEditContact(row) },
          ]}
        />
      ),
    },
  ];

  return (
    <div className="flex h-full min-h-0 w-full flex-col gap-3">
      <SectionCard className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <SectionHeader
          actions={
          <div className="grid w-full grid-cols-1 gap-2 sm:grid-cols-[minmax(220px,1fr)_auto_auto] lg:w-auto lg:min-w-[520px]">
              <SearchInput
                onChange={(event) => {
                  setSearchQuery(event.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Search contacts"
                value={searchQuery}
              />
              <Button
                aria-label="Filter contacts"
                className="relative justify-self-start sm:justify-self-auto"
                onClick={() => {
                  setDraftFilters(filters);
                  setFilterDrawerOpen(true);
                }}
                size="icon"
                type="button"
                variant="outline"
              >
                <AppIcons.filter className="h-5 w-5" />
                {activeFilterCount ? (
                  <span className="absolute -right-2 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-whatsapp px-1 text-[10px] font-semibold text-white">
                    {activeFilterCount}
                  </span>
                ) : null}
              </Button>
              <Button onClick={openAddContact} type="button">
                <AppIcons.assignAgent className="h-5 w-5" />
                Add Contact
              </Button>
            </div>
          }
          description="Review WhatsApp contact records."
          title="Contact List"
        />
        <DataTable
          columns={contactColumns}
          data={visibleContacts}
          emptyState={{
            actionLabel: searchQuery.trim() || activeFilterCount ? "Clear Filters" : undefined,
            description: searchQuery.trim() || activeFilterCount ? "Try changing your search or clearing filters." : undefined,
            onAction: searchQuery.trim() || activeFilterCount ? resetFilters : undefined,
            title: "No contacts found",
            variant: searchQuery.trim() || activeFilterCount ? "filters" : "contacts",
          }}
          getRowId={(row) => row.id}
          pagination={{
            itemLabel: "contacts",
            onPageChange: setCurrentPage,
            page: currentPage,
            pageSize: rowsPerPage,
            totalItems: filteredContacts.length,
          }}
        />
      </SectionCard>

      <ContactFormDialog
        availableTags={availableTags}
        errors={contactFormErrors}
        form={contactForm}
        mode="add"
        onAddTag={addTagToForm}
        onFormChange={(form) => {
          setContactForm(form);
          setContactFormErrors({});
        }}
        onOpenChange={(open) => {
          setAddContactOpen(open);
          if (!open) {
            setContactFormErrors({});
          }
        }}
        onRemoveTag={removeTagFromForm}
        onSubmit={createContact}
        open={addContactOpen}
      />
      <ContactProfileDialog contact={viewContact} onOpenChange={(open) => !open && setViewContact(null)} />
      <ContactFormDialog
        availableTags={availableTags}
        errors={contactFormErrors}
        form={contactForm}
        mode="edit"
        onAddTag={addTagToForm}
        onFormChange={(form) => {
          setContactForm(form);
          setContactFormErrors({});
        }}
        onOpenChange={(open) => {
          if (!open) {
            setEditContact(null);
            setContactFormErrors({});
          }
        }}
        onRemoveTag={removeTagFromForm}
        onSubmit={saveContactChanges}
        open={Boolean(editContact)}
      />
      <ContactFilterSheet
        draftFilters={draftFilters}
        isOpen={filterDrawerOpen}
        onApply={() => {
          setFilters(draftFilters);
          setCurrentPage(1);
          setFilterDrawerOpen(false);
        }}
        onDraftChange={setDraftFilters}
        onOpenChange={setFilterDrawerOpen}
        onReset={() => {
          setDraftFilters(defaultContactFilters);
          setFilters(defaultContactFilters);
          setCurrentPage(1);
          setFilterDrawerOpen(false);
        }}
        tags={availableTags}
      />
      <ConversationHistoryDialog
        contact={historyContact}
        conversation={timelineConversation}
        onConversationSelect={setTimelineConversation}
        onOpenChange={(open) => {
          if (!open) {
            setHistoryContact(null);
            setTimelineConversation(null);
          }
        }}
      />
    </div>
  );
}

function ContactProfileDetails({ contact }: { contact: ContactRecord }) {
  return (
    <div className="mt-5 grid gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <DetailField label="Contact Name" value={contact.name} />
        <DetailField label="Phone Number" value={contact.phone} />
        <DetailField label="Email" value={contact.email} />
        <DetailField label="Conversation History" value={contact.historySummary} />
      </div>
      <DetailField label="Tags">
        <DetailTagList tags={contact.tags} />
      </DetailField>
      <DetailField label="Custom Attributes">
        <CustomAttributesList attributes={contact.customAttributes} />
      </DetailField>
    </div>
  );
}

function ContactProfileDialog({
  contact,
  onOpenChange,
}: {
  contact: ContactRecord | null;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <StandardDialog onOpenChange={onOpenChange} open={Boolean(contact)} title="Contact Profile">
      {contact ? (
        <div className="space-y-5">
          <ContactIdentityBlock
            avatarUrl={contact.avatarUrl}
            initials={contact.initials}
            name={contact.name}
            phone={contact.phone}
          />
          <ContactProfileDetails contact={contact} />
        </div>
      ) : null}
    </StandardDialog>
  );
}

function ContactFormDialog({
  availableTags,
  errors,
  form,
  mode,
  onAddTag,
  onFormChange,
  onOpenChange,
  onRemoveTag,
  onSubmit,
  open,
}: {
  availableTags: string[];
  errors: ContactFormErrors;
  form: ContactFormState;
  mode: "add" | "edit";
  onAddTag: () => void;
  onFormChange: (form: ContactFormState) => void;
  onOpenChange: (open: boolean) => void;
  onRemoveTag: (tag: string) => void;
  onSubmit: () => void;
  open: boolean;
}) {
  const submit = useMockSubmit();
  const normalizedTag = normalizeTagName(form.tagToAdd);
  const matchingTags = availableTags.filter((tag) =>
    tag.toLowerCase().includes(form.tagToAdd.trim().toLowerCase()),
  );
  const exactTagExists = Boolean(normalizedTag) && hasTag(availableTags, normalizedTag);
  const selectedTagExists = Boolean(normalizedTag) && hasTag(form.tags, normalizedTag);
  const isAddMode = mode === "add";

  return (
    <StandardDialog
      description={isAddMode ? "Create a new WhatsApp contact record." : "Update PRD-safe contact fields and tags."}
      footerRight={
        <LoadingButton
          isLoading={submit.isSubmitting}
          loadingText={isAddMode ? "Creating..." : "Saving..."}
          onClick={() => submit.run(onSubmit)}
        >
          {isAddMode ? "Create Contact" : "Save Changes"}
        </LoadingButton>
      }
      onOpenChange={onOpenChange}
      open={open}
      title={isAddMode ? "Add Contact" : "Edit Contact"}
    >
      {open ? (
        <div className="grid gap-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field error={errors.name} label="Contact Name">
              <Input
                onChange={(event) => onFormChange({ ...form, name: event.target.value })}
                placeholder="Enter contact name"
                value={form.name}
              />
            </Field>
            <Field error={errors.phone} label="Phone Number">
              <Input
                onChange={(event) => onFormChange({ ...form, phone: event.target.value })}
                placeholder="+91 98765 43210"
                value={form.phone}
              />
            </Field>
            <Field error={errors.email} label="Email">
              <Input
                onChange={(event) => onFormChange({ ...form, email: event.target.value })}
                placeholder="name@example.com"
                value={form.email}
              />
            </Field>
          </div>

          <Field label="Labels">
            <div className="flex flex-wrap gap-2">
              {form.tags.map((tag) => (
                <span
                  className="inline-flex items-center gap-2 rounded-full border border-border bg-slate-50 px-3 py-1 text-xs text-muted-foreground"
                  key={tag}
                >
                  {tag}
                  <button
                    aria-label={`Remove ${tag} label`}
                    className="text-muted hover:text-foreground"
                    onClick={() => onRemoveTag(tag)}
                    type="button"
                  >
                    x
                  </button>
                </span>
              ))}
            </div>
            <div className="mt-3 grid gap-2">
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  onChange={(event) => onFormChange({ ...form, tagToAdd: event.target.value })}
                  placeholder="Search or create tag"
                  value={form.tagToAdd}
                />
                <Button disabled={!normalizedTag || selectedTagExists} onClick={onAddTag} type="button">
                  {exactTagExists ? "Add Tag" : `Create "${normalizedTag || "Tag"}"`}
                </Button>
              </div>
              {form.tagToAdd.trim() ? (
                <div className="flex flex-wrap gap-2">
                  {matchingTags.map((tag) => (
                    <button
                      className="rounded-full border border-border bg-slate-50 px-3 py-1 text-xs text-muted-foreground transition-colors hover:border-whatsapp/30 hover:bg-whatsapp-light hover:text-whatsapp-dark disabled:cursor-not-allowed disabled:opacity-50"
                      disabled={hasTag(form.tags, tag)}
                      key={tag}
                      onClick={() => onFormChange({ ...form, tagToAdd: tag })}
                      type="button"
                    >
                      {tag}
                    </button>
                  ))}
                  {!exactTagExists && normalizedTag ? (
                    <button
                      className="rounded-full border border-whatsapp/30 bg-whatsapp-light px-3 py-1 text-xs font-medium text-whatsapp-dark"
                      onClick={onAddTag}
                      type="button"
                    >
                      Create "{normalizedTag}"
                    </button>
                  ) : null}
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {availableTags.map((tag) => (
                    <button
                      className="rounded-full border border-border bg-slate-50 px-3 py-1 text-xs text-muted-foreground transition-colors hover:border-whatsapp/30 hover:bg-whatsapp-light hover:text-whatsapp-dark disabled:cursor-not-allowed disabled:opacity-50"
                      disabled={hasTag(form.tags, tag)}
                      key={tag}
                      onClick={() => onFormChange({ ...form, tagToAdd: tag })}
                      type="button"
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              )}
              {selectedTagExists ? (
                <p className="text-xs text-muted-foreground">Tag already added.</p>
              ) : null}
            </div>
          </Field>

          <Field label="Custom Attributes">
            <div className="grid gap-3 sm:grid-cols-2">
              {customAttributeFields.map((field) => (
                <label className="grid gap-2" key={field}>
                  <span className="text-xs font-semibold uppercase tracking-normal text-muted">{field}</span>
                  <Input
                    onChange={(event) =>
                      onFormChange({
                        ...form,
                        customAttributes: { ...form.customAttributes, [field]: event.target.value },
                      })
                    }
                    value={form.customAttributes[field] ?? ""}
                  />
                </label>
              ))}
            </div>
          </Field>
        </div>
      ) : null}
    </StandardDialog>
  );
}

function ContactFilterSheet({
  draftFilters,
  isOpen,
  onApply,
  onDraftChange,
  onOpenChange,
  onReset,
  tags,
}: {
  draftFilters: ContactFilters;
  isOpen: boolean;
  onApply: () => void;
  onDraftChange: (filters: ContactFilters) => void;
  onOpenChange: (open: boolean) => void;
  onReset: () => void;
  tags: string[];
}) {
  if (!isOpen) {
    return null;
  }

  const toggleLabel = (label: string) => {
    onDraftChange({
      ...draftFilters,
      labels: draftFilters.labels.includes(label)
        ? draftFilters.labels.filter((item) => item !== label)
        : [...draftFilters.labels, label],
    });
  };

  return (
    <div className="fixed inset-0 z-50">
      <button
        aria-label="Close filters"
        className="absolute inset-0 bg-slate-950/20"
        onClick={() => onOpenChange(false)}
        type="button"
      />
      <aside className="absolute right-0 top-0 flex h-full w-full max-w-md flex-col bg-card shadow-soft">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-foreground">Filter Contacts</h2>
            <p className="mt-1 text-sm text-muted-foreground">Refine contact records by labels and profile data.</p>
          </div>
          <Button aria-label="Close filters" onClick={() => onOpenChange(false)} size="icon" variant="ghost">
            <AppIcons.close className="h-5 w-5" />
          </Button>
        </div>

        <div className="subtle-scrollbar min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5">
          <FilterGroup title="Labels">
            <div className="flex flex-wrap gap-2">
              {tags.map((tag) => (
                <button
                  className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                    draftFilters.labels.includes(tag)
                      ? "border-whatsapp/30 bg-whatsapp-light text-whatsapp-dark"
                      : "border-border bg-slate-50 text-muted-foreground hover:border-whatsapp/30 hover:bg-whatsapp-light hover:text-whatsapp-dark"
                  }`}
                  key={tag}
                  onClick={() => toggleLabel(tag)}
                  type="button"
                >
                  {tag}
                </button>
              ))}
            </div>
          </FilterGroup>

          <FilterGroup title="Last Interaction">
            <select
              className="h-10 w-full rounded-xl border border-border bg-card px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-whatsapp"
              onChange={(event) =>
                onDraftChange({ ...draftFilters, lastInteraction: event.target.value as ContactFilters["lastInteraction"] })
              }
              value={draftFilters.lastInteraction}
            >
              {lastInteractionOptions.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </select>
          </FilterGroup>

          <FilterGroup title="Has Email">
            <select
              className="h-10 w-full rounded-xl border border-border bg-card px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-whatsapp"
              onChange={(event) =>
                onDraftChange({ ...draftFilters, email: event.target.value as ContactFilters["email"] })
              }
              value={draftFilters.email}
            >
              {emailFilterOptions.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </select>
          </FilterGroup>

          <FilterGroup title="Custom Attribute">
            <select
              className="h-10 w-full rounded-xl border border-border bg-card px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-whatsapp"
              onChange={(event) => onDraftChange({ ...draftFilters, customAttribute: event.target.value })}
              value={draftFilters.customAttribute}
            >
              {["All Attributes", ...customAttributeFields].map((option) => (
                <option key={option}>{option}</option>
              ))}
            </select>
          </FilterGroup>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-4">
          <Button onClick={onReset} variant="outline">Reset</Button>
          <Button onClick={onApply}>Apply Filters</Button>
        </div>
      </aside>
    </div>
  );
}

function FilterGroup({ children, title }: { children: ReactNode; title: string }) {
  return (
    <section>
      <p className="mb-2 text-sm font-medium text-foreground">{title}</p>
      {children}
    </section>
  );
}

function ConversationHistoryDialog({
  contact,
  conversation,
  onConversationSelect,
  onOpenChange,
}: {
  contact: ContactRecord | null;
  conversation: ConversationHistoryRecord | null;
  onConversationSelect: (conversation: ConversationHistoryRecord | null) => void;
  onOpenChange: (open: boolean) => void;
}) {
  const [historySearch, setHistorySearch] = useState("");
  const [visibleHistoryCount, setVisibleHistoryCount] = useState(10);
  const [statusFilter, setStatusFilter] = useState("All Status");
  const contactHistory = conversationHistory.filter((item) => item.contactId === contact?.id);
  const messages = conversationHistoryMessages.filter((message) => message.conversationId === conversation?.id);
  const filteredHistory = useMemo(() => {
    const query = historySearch.trim().toLowerCase();

    return contactHistory.filter((item) => {
      const matchesSearch =
        !query ||
        [item.lastMessage, item.status, item.assignedAgent]
          .join(" ")
          .toLowerCase()
          .includes(query);
      const matchesStatus = statusFilter === "All Status" || item.status === statusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [contactHistory, historySearch, statusFilter]);
  const visibleHistory = filteredHistory.slice(0, visibleHistoryCount);
  const groupedHistory = useMemo(() => groupHistoryByDate(visibleHistory), [visibleHistory]);

  useEffect(() => {
    setHistorySearch("");
    setStatusFilter("All Status");
    setVisibleHistoryCount(10);
  }, [contact?.id]);

  useEffect(() => {
    setVisibleHistoryCount(10);
  }, [historySearch, statusFilter]);

  return (
    <StandardDialog onOpenChange={onOpenChange} open={Boolean(contact)} size="lg" title="Conversation History">
      {contact && !conversation ? (
        <div className="space-y-5">
          <ContactIdentityBlock
            avatarUrl={contact.avatarUrl}
            initials={contact.initials}
            name={contact.name}
            phone={contact.phone}
          />
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <SearchInput
              className="min-w-0 flex-1"
              onChange={(event) => setHistorySearch(event.target.value)}
              placeholder="Search history"
              value={historySearch}
            />
            <select
              className="h-12 w-full rounded-xl border border-border bg-card px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-whatsapp sm:w-[190px]"
              onChange={(event) => setStatusFilter(event.target.value)}
              value={statusFilter}
            >
              {["All Status", "Open", "Pending", "Closed"].map((status) => (
                <option key={status}>{status}</option>
              ))}
            </select>
          </div>
          {contactHistory.length ? (
            groupedHistory.length ? (
              <div className="space-y-5">
                {groupedHistory.map((group) => (
                  <section key={group.date}>
                    <p className="px-1 text-[11px] font-semibold uppercase tracking-normal text-muted">{group.date}</p>
                    <div className="mt-1 divide-y divide-slate-200">
                      {group.items.map((item) => (
                        <div
                          className="grid gap-2 px-2 py-2.5 text-sm sm:grid-cols-[78px_minmax(0,1fr)_86px_120px_52px] sm:items-center"
                          key={item.id}
                        >
                          <p className="text-xs font-medium text-muted-foreground">{item.time}</p>
                          <p className="min-w-0 truncate text-foreground" title={item.lastMessage}>
                            {item.lastMessage}
                          </p>
                          <div>
                            <StatusBadge status={item.status} />
                          </div>
                          <AgentName name={item.assignedAgent} />
                          <Button className="h-8 w-fit px-2" onClick={() => onConversationSelect(item)} size="sm" variant="ghost">
                            View
                          </Button>
                        </div>
                      ))}
                    </div>
                  </section>
                ))}
                {filteredHistory.length > visibleHistoryCount ? (
                  <div className="flex justify-center border-t border-border pt-3">
                    <Button
                      onClick={() => setVisibleHistoryCount((currentCount) => currentCount + 10)}
                      size="sm"
                      variant="outline"
                    >
                      Load More
                    </Button>
                  </div>
                ) : null}
              </div>
            ) : (
              <EmptyState
                actionLabel="Clear Filters"
                onAction={() => {
                  setHistorySearch("");
                  setStatusFilter("All Status");
                }}
                variant="filters"
              />
            )
          ) : (
            <EmptyState
              title="No conversation history"
              description="This contact does not have any recorded WhatsApp conversations yet."
              variant="conversations"
            />
          )}
        </div>
      ) : null}
      {conversation && contact ? (
        <div className="space-y-5">
          <Button onClick={() => onConversationSelect(null)} size="sm" variant="outline">
            Back to history
          </Button>
          <ContactIdentityBlock
            avatarUrl={contact.avatarUrl}
            initials={contact.initials}
            name={contact.name}
            phone={contact.phone}
          />
          <div className="grid gap-4 sm:grid-cols-3">
            <DetailField label="Date" value={conversation.date} />
            <DetailField label="Assigned Agent">
              <div className="mt-2">
                <AgentName name={conversation.assignedAgent} />
              </div>
            </DetailField>
            <DetailField label="Conversation Status">
              <div className="mt-2">
                <StatusBadge status={conversation.status} />
              </div>
            </DetailField>
          </div>
          <div className="space-y-3 rounded-xl bg-slate-50/70 p-4">
            {messages.length ? (
              messages.map((message) => <HistoryMessageBubble key={message.id} message={message} />)
            ) : (
              <EmptyState compact variant="conversations" title="No message timeline" description="This history record does not have messages yet." />
            )}
          </div>
        </div>
      ) : null}
    </StandardDialog>
  );
}

function HistoryMessageBubble({ message }: { message: { content: string; direction: string; status?: string; timestamp: string; type: string } }) {
  const isOutgoing = message.direction === "outgoing";

  return (
    <div className={`flex ${isOutgoing ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[78%] rounded-2xl border px-4 py-3 text-sm ${
          isOutgoing
            ? "border-whatsapp/20 bg-whatsapp-light text-foreground"
            : "border-border bg-card text-foreground"
        }`}
      >
        <p className="text-xs font-semibold uppercase tracking-normal text-muted">{message.type}</p>
        <p className="mt-1 leading-6">{message.content}</p>
        <p className="mt-2 text-xs text-muted-foreground">
          {message.timestamp}
          {isOutgoing && message.status ? ` · ${message.status}` : ""}
        </p>
      </div>
    </div>
  );
}

function AgentName({ name }: { name: string }) {
  if (name === "Unassigned") {
    return <span className="text-xs text-muted-foreground">Unassigned</span>;
  }

  const agent = agents.find((item) => item.name === name);

  return <AvatarWithName initials={agent?.initials} name={name} size="sm" />;
}

function groupHistoryByDate(history: ConversationHistoryRecord[]) {
  const groups = new Map<string, ConversationHistoryRecord[]>();

  history.forEach((item) => {
    const currentGroup = groups.get(item.date) ?? [];
    currentGroup.push(item);
    groups.set(item.date, currentGroup);
  });

  return [...groups.entries()].map(([date, items]) => ({ date, items }));
}

function CustomAttributesList({ attributes }: { attributes: Record<string, string> }) {
  const entries = customAttributeFields
    .map((field) => [field, attributes[field]] as const)
    .filter(([, value]) => Boolean(value));

  if (!entries.length) {
    return <p className="mt-2 text-sm text-muted-foreground">Not available</p>;
  }

  return (
    <div className="mt-2 grid gap-2 sm:grid-cols-2">
      {entries.map(([field, value]) => (
        <div className="rounded-xl bg-slate-50/70 p-3" key={field}>
          <p className="text-xs font-semibold uppercase tracking-normal text-muted">{field}</p>
          <p className="mt-1 text-sm text-foreground">{value}</p>
        </div>
      ))}
    </div>
  );
}

function Field({ children, error, label }: { children: ReactNode; error?: string; label: string }) {
  return (
    <label className="grid gap-2">
      <span className="text-xs font-semibold uppercase tracking-normal text-muted">{label}</span>
      {children}
      {error ? <span className="text-xs font-medium text-destructive">{error}</span> : null}
    </label>
  );
}

function createContactFormState(contact?: ContactRecord): ContactFormState {
  return {
    customAttributes: { ...(contact?.customAttributes ?? {}) },
    email: contact?.email ?? "",
    name: contact?.name ?? "",
    phone: contact?.phone ?? "",
    tagToAdd: "",
    tags: [...(contact?.tags ?? [])],
  };
}

function getInitials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function hasTag(tags: string[], tag: string) {
  return tags.some((item) => item.toLowerCase() === tag.toLowerCase());
}

function normalizeTagName(tag: string) {
  const cleanedTag = tag.trim().replace(/\s+/g, " ");

  if (!cleanedTag) {
    return "";
  }

  return cleanedTag
    .split(" ")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
}

function normalizePhone(phone: string) {
  return phone.replace(/\D/g, "");
}

function getActiveFilterCount(filters: ContactFilters) {
  let count = 0;

  if (filters.labels.length) {
    count += 1;
  }

  if (filters.lastInteraction !== "All Time") {
    count += 1;
  }

  if (filters.email !== "All") {
    count += 1;
  }

  if (filters.customAttribute !== "All Attributes") {
    count += 1;
  }

  return count;
}
