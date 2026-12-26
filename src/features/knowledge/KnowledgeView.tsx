import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { useWorkspace } from '../../hooks/useWorkspace';
import type { DivisionId, KnowledgeDoc } from '../../types/domain';
import { divisionLabel, matchesDivisionScope } from '../../utils/formatters';
import {
  buttonPrimaryClassName,
  buttonSecondaryClassName,
  Drawer,
  FieldLabel,
  inputClassName,
  SectionHeader,
  Surface,
} from '../../components/ui/Primitives';

const CATEGORY_LABELS: Record<KnowledgeDoc['category'], string> = {
  playbook: 'Playbook',
  policy: 'Policy',
  procedure: 'Procedure / SOP',
  financial: 'Financial Policy',
};

export function KnowledgeView() {
  const { state, divisionScope, permissions, createKnowledgeDoc, updateKnowledgeDoc } =
    useWorkspace();
  const docs = useMemo(
    () => state.knowledgeDocs.filter((d) => matchesDivisionScope(d.division, divisionScope)),
    [state.knowledgeDocs, divisionScope],
  );
  const [selectedDocId, setSelectedDocId] = useState<string>(docs[0]?.id ?? '');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<KnowledgeDoc | null>(null);

  const [title, setTitle] = useState('');
  const [division, setDivision] = useState<DivisionId | 'shared'>('shared');
  const [category, setCategory] = useState<KnowledgeDoc['category']>('procedure');
  const [summary, setSummary] = useState('');
  const [content, setContent] = useState('');

  const selectedDoc = docs.find((d) => d.id === selectedDocId) ?? docs[0];

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setDivision(divisionScope === 'all' ? 'shared' : divisionScope);
    setCategory('procedure');
    setSummary('');
    setContent('');
    setDrawerOpen(true);
  };

  const openEdit = (doc: KnowledgeDoc) => {
    setEditing(doc);
    setTitle(doc.title);
    setDivision(doc.division);
    setCategory(doc.category);
    setSummary(doc.summary);
    setContent(doc.content);
    setDrawerOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    const payload = {
      title: title.trim(),
      division,
      category,
      summary: summary.trim(),
      content: content.trim(),
    };
    if (editing) {
      updateKnowledgeDoc(editing.id, payload);
    } else {
      createKnowledgeDoc(payload);
    }
    setDrawerOpen(false);
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Company Knowledge"
        subtitle={`Playbooks, company documents, policies, and procedures for ${divisionLabel(divisionScope)}.`}
        actions={
          <button
            type="button"
            onClick={openCreate}
            disabled={!permissions.canCreateTasks}
            className={buttonPrimaryClassName}
          >
            <Plus className="w-4 h-4" />
            <span>Add Document</span>
          </button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Surface className="lg:col-span-5 divide-y divide-white/[0.06]">
          {docs.map((doc) => (
            <button
              key={doc.id}
              type="button"
              onClick={() => setSelectedDocId(doc.id)}
              className={`w-full text-left p-4 transition-colors cursor-pointer ${
                selectedDoc?.id === doc.id ? 'bg-[#181F2C]' : 'hover:bg-white/[0.03]'
              }`}
            >
              <div className="text-[11px] text-slate-500">
                {CATEGORY_LABELS[doc.category]} · {divisionLabel(doc.division)}
              </div>
              <div className="text-sm font-medium text-slate-100 mt-1">{doc.title}</div>
              <div className="text-xs text-slate-400 mt-1 line-clamp-2">{doc.summary}</div>
            </button>
          ))}
        </Surface>

        <Surface className="lg:col-span-7 p-6">
          {selectedDoc ? (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-white/[0.07]">
                <div className="space-y-1">
                  <div className="text-xs text-slate-400">
                    {CATEGORY_LABELS[selectedDoc.category]} · {divisionLabel(selectedDoc.division)} ·{' '}
                    Updated <span className="font-mono">{selectedDoc.updatedAt}</span>
                  </div>
                  <h2 className="text-xl font-semibold text-slate-100">{selectedDoc.title}</h2>
                </div>
                {permissions.canCreateTasks && (
                  <button
                    type="button"
                    onClick={() => openEdit(selectedDoc)}
                    className={buttonSecondaryClassName}
                  >
                    Edit
                  </button>
                )}
              </div>
              <p className="text-sm text-slate-400 leading-relaxed">{selectedDoc.summary}</p>
              <div className="text-sm text-slate-200 leading-relaxed whitespace-pre-line">
                {selectedDoc.content}
              </div>
            </div>
          ) : (
            <div className="text-sm text-slate-500">No documents in this division scope.</div>
          )}
        </Surface>
      </div>

      <Drawer
        open={drawerOpen}
        title={editing ? `Edit · ${editing.id}` : 'Add Company Document'}
        onClose={() => setDrawerOpen(false)}
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className={buttonSecondaryClassName}
            >
              Cancel
            </button>
            <button type="submit" form="knowledge-form" className={buttonPrimaryClassName}>
              Save
            </button>
          </div>
        }
      >
        <form id="knowledge-form" onSubmit={handleSave} className="space-y-4">
          <div>
            <FieldLabel htmlFor="dt">Title</FieldLabel>
            <input
              id="dt"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className={inputClassName}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel htmlFor="ddiv">Division</FieldLabel>
              <select
                id="ddiv"
                value={division}
                onChange={(e) => setDivision(e.target.value as DivisionId | 'shared')}
                className={inputClassName}
              >
                <option value="shared">Shared / Both</option>
                <option value="adziink">Adziink</option>
                <option value="tamkin_express">Tamkin Express</option>
              </select>
            </div>
            <div>
              <FieldLabel htmlFor="dcat">Category</FieldLabel>
              <select
                id="dcat"
                value={category}
                onChange={(e) => setCategory(e.target.value as KnowledgeDoc['category'])}
                className={inputClassName}
              >
                <option value="playbook">Playbook</option>
                <option value="policy">Policy</option>
                <option value="procedure">Procedure / SOP</option>
                <option value="financial">Financial Policy</option>
              </select>
            </div>
          </div>
          <div>
            <FieldLabel htmlFor="ds">Summary</FieldLabel>
            <input
              id="ds"
              required
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              className={inputClassName}
            />
          </div>
          <div>
            <FieldLabel htmlFor="dc">Content</FieldLabel>
            <textarea
              id="dc"
              required
              rows={8}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className={inputClassName}
            />
          </div>
        </form>
      </Drawer>
    </div>
  );
}
