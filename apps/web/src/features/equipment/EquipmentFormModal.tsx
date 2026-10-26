import React, { useState, useEffect } from 'react';
import { Modal } from '@/components/ui/Modal';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import { api } from '@/app/api/client';

export interface Category {
  id: string;
  name: string;
  slug: string;
}

export interface EquipmentItem {
  id: string;
  name: string;
  categoryId: string;
  serialNumber: string;
  make?: string;
  model?: string;
  year?: number;
  status: string;
  dailyRatePaise: number;
  hourlyRatePaise?: number;
  currentMeterHours: number | string;
}

interface EquipmentFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  categories: Category[];
  initialData?: EquipmentItem | null;
}

export function EquipmentFormModal({
  isOpen,
  onClose,
  onSuccess,
  categories,
  initialData,
}: EquipmentFormModalProps) {
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [make, setMake] = useState('');
  const [model, setModel] = useState('');
  const [year, setYear] = useState<number>(2024);
  const [dailyRateRupees, setDailyRateRupees] = useState('15000');
  const [currentMeterHours, setCurrentMeterHours] = useState('0');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (initialData) {
      setName(initialData.name);
      setCategoryId(initialData.categoryId);
      setSerialNumber(initialData.serialNumber);
      setMake(initialData.make || '');
      setModel(initialData.model || '');
      setYear(initialData.year || 2024);
      setDailyRateRupees((initialData.dailyRatePaise / 100).toString());
      setCurrentMeterHours(initialData.currentMeterHours.toString());
    } else {
      setName('');
      setCategoryId(categories[0]?.id || '');
      setSerialNumber('');
      setMake('');
      setModel('');
      setYear(2024);
      setDailyRateRupees('15000');
      setCurrentMeterHours('0');
    }
  }, [initialData, categories, isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const rateInPaise = Math.round(parseFloat(dailyRateRupees) * 100);
    if (isNaN(rateInPaise) || rateInPaise <= 0) {
      setError('Please provide a valid daily rental rate in Rupees');
      return;
    }

    setIsLoading(true);
    try {
      if (initialData) {
        // Edit existing equipment
        await api.patch(`/equipment/${initialData.id}`, {
          name,
          categoryId,
          make: make || undefined,
          model: model || undefined,
          year: year ? Number(year) : undefined,
          dailyRatePaise: rateInPaise,
          currentMeterHours: parseFloat(currentMeterHours) || 0,
        });
      } else {
        // Create new equipment
        await api.post('/equipment', {
          name,
          categoryId,
          serialNumber: serialNumber.trim(),
          make: make || undefined,
          model: model || undefined,
          year: year ? Number(year) : undefined,
          dailyRatePaise: rateInPaise,
          currentMeterHours: parseFloat(currentMeterHours) || 0,
        });
      }
      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to save equipment. Ensure serial number is unique.');
    } finally {
      setIsLoading(false);
    }
  };

  const categoryOptions = categories.map((c) => ({ label: c.name, value: c.id }));

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={initialData ? 'Edit Fleet Equipment' : 'Register New Fleet Unit'}
      description="Configure specifications, unique serial tracking, and rental tariffs in INR paise"
      maxWidth="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <Alert variant="error">{error}</Alert>}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <Input
              label="Equipment Name"
              placeholder="e.g. CAT 320D Hydraulic Excavator"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <Select
            label="Category"
            options={categoryOptions}
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            required
          />

          <Input
            label="Serial / VIN Number"
            placeholder="e.g. CAT-320D-9981"
            required
            disabled={!!initialData}
            value={serialNumber}
            onChange={(e) => setSerialNumber(e.target.value)}
            helperText={initialData ? 'Serial numbers are immutable' : 'Must be unique in your organization'}
          />

          <Input
            label="Manufacturer / Make"
            placeholder="e.g. Caterpillar"
            value={make}
            onChange={(e) => setMake(e.target.value)}
          />

          <Input
            label="Model Number"
            placeholder="e.g. 320D Series 2"
            value={model}
            onChange={(e) => setModel(e.target.value)}
          />

          <Input
            type="number"
            label="Manufacturing Year"
            placeholder="2024"
            min={1990}
            max={2030}
            value={year}
            onChange={(e) => setYear(parseInt(e.target.value, 10))}
          />

          <Input
            type="number"
            label="Daily Rental Rate (₹)"
            placeholder="15000"
            min={100}
            step={100}
            required
            value={dailyRateRupees}
            onChange={(e) => setDailyRateRupees(e.target.value)}
            helperText={`Stored precisely as ${Math.round(parseFloat(dailyRateRupees || '0') * 100)} paise`}
          />

          <Input
            type="number"
            label="Current Hour Meter"
            placeholder="0.0"
            min={0}
            step={0.1}
            value={currentMeterHours}
            onChange={(e) => setCurrentMeterHours(e.target.value)}
            helperText="Engine run hours logged on machine"
          />
        </div>

        <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
          <Button type="button" variant="outline" onClick={onClose} disabled={isLoading}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" isLoading={isLoading}>
            {initialData ? 'Update Machine' : 'Register Machine'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
