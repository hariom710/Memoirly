import { useState, useEffect, useRef } from 'react';
import { Button } from './ui';
import { Card, ErrorText } from './ui';

export function MemoryBook({ entries }: { entries: any[] }) {
  const [dateRange, setDateRange] = useState<{ start: string; end: string }>({ start: '', end: '' });
  const [collections, setCollections] = useState<string[]>([]);
  const [selectedCollections, setSelectedCollections] = useState<string[]>([]);
  const [title, setTitle] = useState<string>('');
  const [subtitle, setSubtitle] = useState<string>('');
  const [coverImage, setCoverImage] = useState<string>('');
  const printRef = useRef<HTMLButtonElement>(null);

  const handlePrint = () => {
    if (printRef.current) {
      printRef.current.focus();
      printRef.current.click();
    }
  };

  return (
    <Card className="p-8">
      <h2 className="text-2xl font-bold mb-6">Memory Book PDF</h2>

      <div className="mb-4">
        <label className="block text-sm font-medium mb-2">Date Range</label>
        <div className="flex items-center gap-2">
          <input
            type="date"
            className="rounded-xl border border-black/5 px-3 py-2"
            onChange={(e) => setDateRange({ start: e.target.value, end: dateRange.end })}
            placeholder="Start date"
            value={dateRange.start}
          />
          <input
            type="date"
            className="rounded-xl border border-black/5 px-3 py-2"
            onChange={(e) => setDateRange({ start: dateRange.start, end: e.target.value })}
            placeholder="End date"
            value={dateRange.end}
          />
        </div>
      </div>

      <div className="mb-4">
        <label className="block text-sm font-medium mb-2">Title</label>
        <input
          type="text"
          className="w-full rounded-xl border border-black/5 px-3 py-2"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Book title"
        />
        <label className="block text-sm font-medium mt-4 mb-2">Subtitle</label>
        <input
          type="text"
          className="w-full rounded-xl border border-black/5 px-3 py-2"
          value={subtitle}
          onChange={(e) => setSubtitle(e.target.value)}
          placeholder="Subtitle"
        />
      </div>

      <div className="mb-4">
        <label className="block text-sm font-medium mb-2">Cover Image</label>
        <input
          type="file"
          accept="image/*"
          className="w-full rounded-xl border border-black/5 px-3 py-2"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              const reader = new FileReader();
              reader.onload = (e) => setCoverImage(e.target?.result as string);
              reader.readAsDataURL(file);
            }
          }}
        />
        {coverImage && (
          <img
            src={coverImage}
            className="mt-2 rounded-xl h-32 object-cover"
            alt="Cover image"
          />
        )}
      </div>

      <div className="mb-4">
        <label className="block text-sm font-medium mb-2">Entries ({entries.length})</label>
        <Button onClick={handlePrint} className="mt-2">
          Print Preview
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {entries.map((entry) => (
          <Card key={entry.id} className="p-4 h-100">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-medium truncate">{entry.title || 'Untitled'}</h3>
                <p className="text-sm text-muted line-clamp-2">
                  {entry.content?.slice(0, 100) ?? ''}
                </p>
              </div>
              <span className="text-xs text-muted">
                {new Date(entry.date).toLocaleDateString()}
              </span>
            </div>
          </Card>
        ))}
      </div>
    </Card>
  );
}