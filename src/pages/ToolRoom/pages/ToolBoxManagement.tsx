// src/pages/ToolRoom/pages/ToolBoxManagement.tsx
// Tool Box Master: link existing whole-box inventory assets to a model and
// maintain the model's standard contents. Assignment / handover is a later step.

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/context/AuthContext";
import toast from "react-hot-toast";
import {
  AlertTriangle,
  Archive,
  Boxes,
  CheckCircle2,
  ClipboardList,
  Edit3,
  Loader2,
  PackageCheck,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  X,
} from "lucide-react";

type TabKey = "boxes" | "models" | "contents";

type ToolBoxModel = {
  id: string;
  brand: string;
  model_code: string;
  model_name: string;
  description: string | null;
  is_active: boolean;
  created_at: string;
};

type ModelItem = {
  id: string;
  model_id: string;
  item_name: string;
  specification: string | null;
  part_number: string | null;
  unit: string;
  standard_quantity: number;
  sort_order: number;
  notes: string | null;
  is_active: boolean;
};

type UnregisteredInventory = {
  inventory_tool_id: string;
  name: string;
  category: string;
  location: string;
  quantity: number;
  available_quantity: number;
  description: string | null;
  is_active: boolean;
};

type RegisteredToolBox = {
  id: string;
  inventory_tool_id: string;
  box_code: string;
  model_id: string;
  received_at: string | null;
  notes: string | null;
  status: "active" | "inactive";
  created_at: string;
  inventory?: UnregisteredInventory | null;
  model?: ToolBoxModel | null;
};

type ModelDraft = {
  brand: string;
  model_code: string;
  model_name: string;
  description: string;
};

type ItemDraft = {
  item_name: string;
  specification: string;
  part_number: string;
  unit: string;
  standard_quantity: string;
  sort_order: string;
  notes: string;
};

const EMPTY_MODEL: ModelDraft = {
  brand: "",
  model_code: "",
  model_name: "",
  description: "",
};

const EMPTY_ITEM: ItemDraft = {
  item_name: "",
  specification: "",
  part_number: "",
  unit: "pcs",
  standard_quantity: "1",
  sort_order: "0",
  notes: "",
};

const normalizeRole = (role: unknown) =>
  String(role ?? "").trim().toLowerCase().replace(/[\s_-]+/g, "");

const errorMessage = (error: unknown) => {
  if (error && typeof error === "object" && "message" in error) {
    return String((error as { message?: unknown }).message || "Terjadi kesalahan database.");
  }
  return "Terjadi kesalahan yang tidak diketahui.";
};

const formatDate = (value: string | null | undefined) => {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
};

const inputClass =
  "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100";
const labelClass = "block text-sm font-medium text-slate-700";
const primaryButtonClass =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50";
const secondaryButtonClass =
  "inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50";

export default function ToolBoxManagement() {
  const { user } = useAuth();
  const role = normalizeRole(user?.role);
  const canManage = ["admin", "administrator", "superadmin", "toolkeeper"].includes(role);

  const [activeTab, setActiveTab] = useState<TabKey>("boxes");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [models, setModels] = useState<ToolBoxModel[]>([]);
  const [unregisteredInventory, setUnregisteredInventory] = useState<UnregisteredInventory[]>([]);
  const [registeredBoxes, setRegisteredBoxes] = useState<RegisteredToolBox[]>([]);
  const [modelItems, setModelItems] = useState<ModelItem[]>([]);
  const [selectedModelId, setSelectedModelId] = useState("");
  const [boxSearch, setBoxSearch] = useState("");
  const [modelSearch, setModelSearch] = useState("");

  const [showModelForm, setShowModelForm] = useState(false);
  const [editingModel, setEditingModel] = useState<ToolBoxModel | null>(null);
  const [modelDraft, setModelDraft] = useState<ModelDraft>(EMPTY_MODEL);

  const [showItemForm, setShowItemForm] = useState(false);
  const [editingItem, setEditingItem] = useState<ModelItem | null>(null);
  const [itemDraft, setItemDraft] = useState<ItemDraft>(EMPTY_ITEM);

  const [showRegisterForm, setShowRegisterForm] = useState(false);
  const [registerDraft, setRegisterDraft] = useState({
    inventory_tool_id: "",
    box_code: "",
    model_id: "",
    received_at: new Date().toISOString().slice(0, 10),
    notes: "",
  });

  const selectedModel = useMemo(
    () => models.find((model) => model.id === selectedModelId) || null,
    [models, selectedModelId]
  );

  const activeModelItems = useMemo(
    () => modelItems.filter((item) => item.is_active),
    [modelItems]
  );

  const filteredBoxes = useMemo(() => {
    const search = boxSearch.trim().toLowerCase();
    if (!search) return registeredBoxes;
    return registeredBoxes.filter((box) =>
      [
        box.box_code,
        box.inventory?.name,
        box.inventory?.location,
        box.model?.brand,
        box.model?.model_code,
        box.model?.model_name,
      ].some((value) => String(value || "").toLowerCase().includes(search))
    );
  }, [registeredBoxes, boxSearch]);

  const filteredModels = useMemo(() => {
    const search = modelSearch.trim().toLowerCase();
    if (!search) return models;
    return models.filter((model) =>
      [model.brand, model.model_code, model.model_name, model.description]
        .some((value) => String(value || "").toLowerCase().includes(search))
    );
  }, [models, modelSearch]);

  const refreshMasterData = useCallback(async () => {
    setLoading(true);
    try {
      const [modelsResult, unregisteredResult, boxesResult] = await Promise.all([
        supabase.from("tool_box_models").select("*").order("brand").order("model_name"),
        supabase.from("v_tool_box_unregistered_inventory").select("*").order("name"),
        supabase.from("tool_boxes").select("*").order("created_at", { ascending: false }),
      ]);

      if (modelsResult.error) throw modelsResult.error;
      if (unregisteredResult.error) throw unregisteredResult.error;
      if (boxesResult.error) throw boxesResult.error;

      const modelRows = (modelsResult.data || []) as ToolBoxModel[];
      const unregisteredRows = (unregisteredResult.data || []) as UnregisteredInventory[];
      const boxRows = (boxesResult.data || []) as Omit<RegisteredToolBox, "inventory" | "model">[];

      const inventoryIds = Array.from(new Set(boxRows.map((box) => box.inventory_tool_id)));
      const modelIds = Array.from(new Set(boxRows.map((box) => box.model_id)));

      const [inventoryResult, linkedModelsResult] = await Promise.all([
        inventoryIds.length
          ? supabase
              .from("tools")
              .select("id, name, category, location, quantity, available_quantity, description, is_active")
              .in("id", inventoryIds)
          : Promise.resolve({ data: [], error: null }),
        modelIds.length
          ? supabase.from("tool_box_models").select("*").in("id", modelIds)
          : Promise.resolve({ data: [], error: null }),
      ]);

      if (inventoryResult.error) throw inventoryResult.error;
      if (linkedModelsResult.error) throw linkedModelsResult.error;

      const inventoryById = new Map(
        ((inventoryResult.data || []) as Array<UnregisteredInventory & { id: string }>).map((row) => [row.id, row])
      );
      const modelById = new Map(
        ((linkedModelsResult.data || []) as ToolBoxModel[]).map((row) => [row.id, row])
      );

      setModels(modelRows);
      setUnregisteredInventory(unregisteredRows);
      setRegisteredBoxes(
        boxRows.map((box) => ({
          ...box,
          inventory: inventoryById.get(box.inventory_tool_id) || null,
          model: modelById.get(box.model_id) || null,
        }))
      );

      setSelectedModelId((current) =>
        current && modelRows.some((model) => model.id === current)
          ? current
          : modelRows[0]?.id || ""
      );
      setRegisterDraft((current) => ({
        ...current,
        model_id: current.model_id && modelRows.some((model) => model.id === current.model_id)
          ? current.model_id
          : modelRows.find((model) => model.is_active)?.id || "",
      }));
    } catch (error) {
      console.error("LOAD TOOL BOX MASTER ERROR:", error);
      toast.error(`Gagal memuat Tool Box Master: ${errorMessage(error)}`);
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshModelItems = useCallback(async (modelId: string) => {
    if (!modelId) {
      setModelItems([]);
      return;
    }
    const { data, error } = await supabase
      .from("tool_box_model_items")
      .select("*")
      .eq("model_id", modelId)
      .order("sort_order", { ascending: true })
      .order("item_name", { ascending: true });

    if (error) {
      console.error("LOAD STANDARD CONTENTS ERROR:", error);
      toast.error(`Gagal memuat Standard Contents: ${errorMessage(error)}`);
      setModelItems([]);
      return;
    }
    setModelItems((data || []) as ModelItem[]);
  }, []);

  useEffect(() => {
    void refreshMasterData();
  }, [refreshMasterData]);

  useEffect(() => {
    void refreshModelItems(selectedModelId);
  }, [selectedModelId, refreshModelItems]);

  const openNewModel = () => {
    setEditingModel(null);
    setModelDraft(EMPTY_MODEL);
    setShowModelForm(true);
  };

  const openEditModel = (model: ToolBoxModel) => {
    setEditingModel(model);
    setModelDraft({
      brand: model.brand,
      model_code: model.model_code,
      model_name: model.model_name,
      description: model.description || "",
    });
    setShowModelForm(true);
  };

  const saveModel = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canManage) return;
    if (!modelDraft.brand.trim() || !modelDraft.model_code.trim() || !modelDraft.model_name.trim()) {
      toast.error("Brand, Model Code, dan Model Name wajib diisi.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        brand: modelDraft.brand.trim(),
        model_code: modelDraft.model_code.trim(),
        model_name: modelDraft.model_name.trim(),
        description: modelDraft.description.trim() || null,
      };

      if (editingModel) {
        const { error } = await supabase
          .from("tool_box_models")
          .update(payload)
          .eq("id", editingModel.id);
        if (error) throw error;
        toast.success("Model Tool Box berhasil diperbarui.");
      } else {
        const { data, error } = await supabase
          .from("tool_box_models")
          .insert({ ...payload, created_by: user?.id || null })
          .select("id")
          .single();
        if (error) throw error;
        if (data?.id) setSelectedModelId(data.id);
        toast.success("Model Tool Box berhasil ditambahkan.");
      }

      setShowModelForm(false);
      setEditingModel(null);
      setModelDraft(EMPTY_MODEL);
      await refreshMasterData();
      if (editingModel) await refreshModelItems(editingModel.id);
    } catch (error) {
      console.error("SAVE TOOL BOX MODEL ERROR:", error);
      toast.error(`Gagal menyimpan model: ${errorMessage(error)}`);
    } finally {
      setSaving(false);
    }
  };

  const openNewItem = () => {
    if (!selectedModelId) {
      toast.error("Pilih atau buat model Tool Box terlebih dahulu.");
      return;
    }
    setEditingItem(null);
    setItemDraft(EMPTY_ITEM);
    setShowItemForm(true);
  };

  const openEditItem = (item: ModelItem) => {
    setEditingItem(item);
    setItemDraft({
      item_name: item.item_name,
      specification: item.specification || "",
      part_number: item.part_number || "",
      unit: item.unit,
      standard_quantity: String(item.standard_quantity),
      sort_order: String(item.sort_order),
      notes: item.notes || "",
    });
    setShowItemForm(true);
  };

  const saveModelItem = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canManage || !selectedModelId) return;

    const quantity = Number(itemDraft.standard_quantity);
    const sortOrder = Number(itemDraft.sort_order || 0);
    if (!itemDraft.item_name.trim() || !Number.isInteger(quantity) || quantity < 1) {
      toast.error("Nama item wajib diisi dan standard quantity minimal 1.");
      return;
    }
    if (!itemDraft.unit.trim() || !Number.isInteger(sortOrder) || sortOrder < 0) {
      toast.error("Unit wajib diisi dan sort order harus bilangan bulat minimal 0.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        model_id: selectedModelId,
        item_name: itemDraft.item_name.trim(),
        specification: itemDraft.specification.trim() || null,
        part_number: itemDraft.part_number.trim() || null,
        unit: itemDraft.unit.trim(),
        standard_quantity: quantity,
        sort_order: sortOrder,
        notes: itemDraft.notes.trim() || null,
      };

      if (editingItem) {
        const { error } = await supabase
          .from("tool_box_model_items")
          .update(payload)
          .eq("id", editingItem.id);
        if (error) throw error;
        toast.success("Standard content berhasil diperbarui.");
      } else {
        const { error } = await supabase
          .from("tool_box_model_items")
          .insert({ ...payload, created_by: user?.id || null });
        if (error) throw error;
        toast.success("Standard content berhasil ditambahkan.");
      }

      setShowItemForm(false);
      setEditingItem(null);
      setItemDraft(EMPTY_ITEM);
      await refreshModelItems(selectedModelId);
    } catch (error) {
      console.error("SAVE TOOL BOX ITEM ERROR:", error);
      toast.error(`Gagal menyimpan Standard Contents: ${errorMessage(error)}`);
    } finally {
      setSaving(false);
    }
  };

  const toggleItemActive = async (item: ModelItem) => {
    if (!canManage) return;
    const action = item.is_active ? "menonaktifkan" : "mengaktifkan";
    if (!window.confirm(`Yakin ${action} item '${item.item_name}'?`)) return;

    setSaving(true);
    try {
      const { error } = await supabase
        .from("tool_box_model_items")
        .update({ is_active: !item.is_active })
        .eq("id", item.id);
      if (error) throw error;
      toast.success(`Item berhasil ${item.is_active ? "dinonaktifkan" : "diaktifkan"}.`);
      await refreshModelItems(selectedModelId);
    } catch (error) {
      toast.error(`Gagal mengubah status item: ${errorMessage(error)}`);
    } finally {
      setSaving(false);
    }
  };

  const registerToolBox = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canManage) return;
    if (!registerDraft.inventory_tool_id || !registerDraft.model_id || !registerDraft.box_code.trim()) {
      toast.error("Inventory Record, Model, dan Box Code wajib dipilih/diisi.");
      return;
    }

    const selectedInventory = unregisteredInventory.find(
      (row) => row.inventory_tool_id === registerDraft.inventory_tool_id
    );
    if (!selectedInventory) {
      toast.error("Inventory Record tidak ditemukan atau sudah terdaftar.");
      return;
    }
    if (Number(selectedInventory.quantity) !== 1) {
      toast.error(
        "Qty inventory Tool Box harus 1 per aset fisik. Pisahkan record inventaris terlebih dahulu sebelum registrasi."
      );
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase.from("tool_boxes").insert({
        inventory_tool_id: registerDraft.inventory_tool_id,
        box_code: registerDraft.box_code.trim(),
        model_id: registerDraft.model_id,
        received_at: registerDraft.received_at || null,
        notes: registerDraft.notes.trim() || null,
        created_by: user?.id || null,
      });
      if (error) throw error;

      toast.success("Tool Box berhasil diregistrasikan tanpa membuat ulang aset inventaris.");
      setShowRegisterForm(false);
      setRegisterDraft({
        inventory_tool_id: "",
        box_code: "",
        model_id: models.find((model) => model.is_active)?.id || "",
        received_at: new Date().toISOString().slice(0, 10),
        notes: "",
      });
      await refreshMasterData();
    } catch (error) {
      console.error("REGISTER TOOL BOX ERROR:", error);
      toast.error(`Gagal registrasi Tool Box: ${errorMessage(error)}`);
    } finally {
      setSaving(false);
    }
  };

  const activeModels = models.filter((model) => model.is_active);

  if (loading) {
    return (
      <div className="flex min-h-[320px] items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-blue-600" />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Boxes className="h-6 w-6 text-blue-600" />
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Tool Box Management</h1>
          </div>
          <p className="mt-1 max-w-3xl text-sm text-slate-500">
            Registrasi aset Tool Box dari Inventory Records, pengelolaan model produk, dan daftar isi standar.
          </p>
        </div>
        <button type="button" onClick={() => void refreshMasterData()} className={secondaryButtonClass}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </button>
      </div>

      <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" />
          <div className="text-sm leading-6 text-blue-900">
            <p className="font-semibold">Pemisahan aset dan isi Tool Box</p>
            <p>
              Record kategori <strong>Tools Box</strong> di Tool List tetap menjadi satu aset utuh untuk Stock Reconciliation existing. Halaman ini hanya menghubungkan aset tersebut ke model dan mengelola daftar isi standar. Item isi tidak menambah/mengurangi stock inventaris induk dan tidak diproses melalui Borrow &amp; Return.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Registered Tool Boxes</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">{registeredBoxes.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Not Yet Registered</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">{unregisteredInventory.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Product Models</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">{models.length}</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200">
        {([
          ["boxes", "Tool Box Register", Boxes],
          ["models", "Product Models", Settings2],
          ["contents", "Standard Contents", ClipboardList],
        ] as const).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setActiveTab(key)}
            className={`inline-flex items-center gap-2 border-b-2 px-3 py-3 text-sm font-semibold transition ${
              activeTab === key
                ? "border-blue-600 text-blue-700"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <Icon className="h-4 w-4" /> {label}
          </button>
        ))}
      </div>

      {activeTab === "boxes" && (
        <section className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Tool Box Register</h2>
              <p className="text-sm text-slate-500">Hubungkan aset Tools Box yang sudah ada di Inventory Records.</p>
            </div>
            {canManage && (
              <button
                type="button"
                onClick={() => {
                  if (activeModels.length === 0) {
                    toast.error("Buat Product Model aktif terlebih dahulu.");
                    setActiveTab("models");
                    return;
                  }
                  if (unregisteredInventory.length === 0) {
                    toast("Tidak ada aset Tools Box yang menunggu registrasi.");
                    return;
                  }
                  setRegisterDraft((current) => ({
                    ...current,
                    model_id: current.model_id || activeModels[0].id,
                  }));
                  setShowRegisterForm(true);
                }}
                className={primaryButtonClass}
              >
                <Plus className="h-4 w-4" /> Register Existing Asset
              </button>
            )}
          </div>

          {showRegisterForm && canManage && (
            <form onSubmit={registerToolBox} className="rounded-xl border border-blue-200 bg-white p-4 shadow-sm sm:p-5">
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-slate-900">Register Tool Box Asset</h3>
                  <p className="text-xs text-slate-500">Pilih record inventaris yang sudah dibuat saat Tool Box diterima dari SM.</p>
                </div>
                <button type="button" onClick={() => setShowRegisterForm(false)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close">
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <label className={labelClass}>
                  Inventory Record <span className="text-rose-600">*</span>
                  <select
                    className={inputClass}
                    value={registerDraft.inventory_tool_id}
                    onChange={(event) => setRegisterDraft((current) => ({ ...current, inventory_tool_id: event.target.value }))}
                    required
                  >
                    <option value="">Select Tools Box asset...</option>
                    {unregisteredInventory.map((asset) => (
                      <option key={asset.inventory_tool_id} value={asset.inventory_tool_id}>
                        {asset.name} — {asset.description || "No asset code/description"} — Qty {asset.quantity}
                      </option>
                    ))}
                  </select>
                  <span className="mt-1 block text-xs font-normal text-slate-500">Satu record inventory hanya dapat diregistrasikan satu kali.</span>
                </label>
                <label className={labelClass}>
                  Tool Box Code <span className="text-rose-600">*</span>
                  <input
                    className={inputClass}
                    value={registerDraft.box_code}
                    onChange={(event) => setRegisterDraft((current) => ({ ...current, box_code: event.target.value }))}
                    placeholder="Contoh: SJX278"
                    maxLength={80}
                    required
                  />
                  <span className="mt-1 block text-xs font-normal text-slate-500">Masukkan kode aset/identitas box yang tercantum di fisik atau label inventory.</span>
                </label>
                <label className={labelClass}>
                  Product Model <span className="text-rose-600">*</span>
                  <select
                    className={inputClass}
                    value={registerDraft.model_id}
                    onChange={(event) => setRegisterDraft((current) => ({ ...current, model_id: event.target.value }))}
                    required
                  >
                    <option value="">Select model...</option>
                    {activeModels.map((model) => (
                      <option key={model.id} value={model.id}>
                        {model.brand} — {model.model_code} — {model.model_name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={labelClass}>
                  Received Date
                  <input
                    type="date"
                    className={inputClass}
                    value={registerDraft.received_at}
                    onChange={(event) => setRegisterDraft((current) => ({ ...current, received_at: event.target.value }))}
                  />
                </label>
                <label className={`${labelClass} md:col-span-2`}>
                  Notes
                  <textarea
                    className={inputClass}
                    rows={2}
                    value={registerDraft.notes}
                    onChange={(event) => setRegisterDraft((current) => ({ ...current, notes: event.target.value }))}
                    placeholder="Optional receiving / identification notes"
                  />
                </label>
              </div>

              {registerDraft.inventory_tool_id && (
                <div className="mt-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
                  {(() => {
                    const asset = unregisteredInventory.find((row) => row.inventory_tool_id === registerDraft.inventory_tool_id);
                    if (!asset) return null;
                    return (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span><strong>{asset.name}</strong> · {asset.location}</span>
                        <span className={asset.quantity === 1 ? "text-emerald-700" : "font-semibold text-rose-700"}>
                          Inventory Qty: {asset.quantity} {asset.quantity === 1 ? "(valid asset record)" : "(must be 1 per physical box)"}
                        </span>
                      </div>
                    );
                  })()}
                </div>
              )}

              <div className="mt-4 flex flex-wrap justify-end gap-2">
                <button type="button" onClick={() => setShowRegisterForm(false)} className={secondaryButtonClass}>Cancel</button>
                <button type="submit" disabled={saving} className={primaryButtonClass}>
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <PackageCheck className="h-4 w-4" />}
                  Save Tool Box Register
                </button>
              </div>
            </form>
          )}

          <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="font-semibold text-slate-900">Registered Boxes</h3>
                <p className="text-xs text-slate-500">{filteredBoxes.length} registered assets</p>
              </div>
              <div className="relative w-full sm:max-w-xs">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input className={`${inputClass} mt-0 pl-9`} value={boxSearch} onChange={(event) => setBoxSearch(event.target.value)} placeholder="Search box code, model, location..." />
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-[850px] w-full text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3 text-left">Tool Box Code</th>
                    <th className="px-4 py-3 text-left">Inventory Asset</th>
                    <th className="px-4 py-3 text-left">Model</th>
                    <th className="px-4 py-3 text-left">Location</th>
                    <th className="px-4 py-3 text-left">Received</th>
                    <th className="px-4 py-3 text-center">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredBoxes.map((box) => (
                    <tr key={box.id} className="border-t border-slate-100 hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-semibold text-slate-900">{box.box_code}</td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-800">{box.inventory?.name || "Inventory record not found"}</p>
                        <p className="text-xs text-slate-500">{box.inventory?.description || box.inventory_tool_id}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-800">{box.model?.model_name || "-"}</p>
                        <p className="text-xs text-slate-500">{box.model ? `${box.model.brand} · ${box.model.model_code}` : "Model not found"}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{box.inventory?.location || "-"}</td>
                      <td className="px-4 py-3 text-slate-600">{formatDate(box.received_at)}</td>
                      <td className="px-4 py-3 text-center">
                        <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${box.status === "active" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                          {box.status === "active" ? "Active" : "Inactive"}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {filteredBoxes.length === 0 && (
                    <tr><td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">Belum ada Tool Box yang diregistrasikan atau tidak ada hasil pencarian.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {unregisteredInventory.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <p><strong>{unregisteredInventory.length} inventory record(s)</strong> kategori Tools Box belum dihubungkan dengan Tool Box Master.</p>
              </div>
            </div>
          )}
        </section>
      )}

      {activeTab === "models" && (
        <section className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Product Models</h2>
              <p className="text-sm text-slate-500">Satu model dapat digunakan oleh banyak Tool Box dengan standar isi yang sama.</p>
            </div>
            {canManage && <button type="button" onClick={openNewModel} className={primaryButtonClass}><Plus className="h-4 w-4" /> Add Product Model</button>}
          </div>

          {showModelForm && canManage && (
            <form onSubmit={saveModel} className="rounded-xl border border-blue-200 bg-white p-4 shadow-sm sm:p-5">
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-slate-900">{editingModel ? "Edit Product Model" : "New Product Model"}</h3>
                  <p className="text-xs text-slate-500">Contoh brand dan model dapat diisi berdasarkan label produk dari supplier.</p>
                </div>
                <button type="button" onClick={() => setShowModelForm(false)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><X className="h-5 w-5" /></button>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <label className={labelClass}>Brand <span className="text-rose-600">*</span><input className={inputClass} value={modelDraft.brand} onChange={(event) => setModelDraft((current) => ({ ...current, brand: event.target.value }))} placeholder="Contoh: Tekiro" required /></label>
                <label className={labelClass}>Model Code <span className="text-rose-600">*</span><input className={inputClass} value={modelDraft.model_code} onChange={(event) => setModelDraft((current) => ({ ...current, model_code: event.target.value }))} placeholder="Contoh: ST-TB1651" required /></label>
                <label className={labelClass}>Model Name <span className="text-rose-600">*</span><input className={inputClass} value={modelDraft.model_name} onChange={(event) => setModelDraft((current) => ({ ...current, model_name: event.target.value }))} placeholder="Contoh: Steel Tool Box Set" required /></label>
                <label className={`${labelClass} md:col-span-3`}>Description<textarea className={inputClass} rows={2} value={modelDraft.description} onChange={(event) => setModelDraft((current) => ({ ...current, description: event.target.value }))} placeholder="Optional product description" /></label>
              </div>
              <div className="mt-4 flex justify-end gap-2">
                <button type="button" onClick={() => setShowModelForm(false)} className={secondaryButtonClass}>Cancel</button>
                <button type="submit" disabled={saving} className={primaryButtonClass}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} Save Model</button>
              </div>
            </form>
          )}

          <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 p-4">
              <div className="relative w-full sm:max-w-xs">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input className={`${inputClass} mt-0 pl-9`} value={modelSearch} onChange={(event) => setModelSearch(event.target.value)} placeholder="Search brand or model..." />
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-[760px] w-full text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr><th className="px-4 py-3 text-left">Brand</th><th className="px-4 py-3 text-left">Model Code</th><th className="px-4 py-3 text-left">Model Name</th><th className="px-4 py-3 text-center">Status</th><th className="px-4 py-3 text-right">Action</th></tr>
                </thead>
                <tbody>
                  {filteredModels.map((model) => (
                    <tr key={model.id} className="border-t border-slate-100">
                      <td className="px-4 py-3 font-medium text-slate-800">{model.brand}</td>
                      <td className="px-4 py-3 font-semibold text-slate-900">{model.model_code}</td>
                      <td className="px-4 py-3 text-slate-700">{model.model_name}</td>
                      <td className="px-4 py-3 text-center"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${model.is_active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{model.is_active ? "Active" : "Inactive"}</span></td>
                      <td className="px-4 py-3 text-right">{canManage && <button type="button" onClick={() => openEditModel(model)} className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50"><Edit3 className="h-3.5 w-3.5" /> Edit</button>}</td>
                    </tr>
                  ))}
                  {filteredModels.length === 0 && <tr><td colSpan={5} className="px-4 py-10 text-center text-sm text-slate-500">Belum ada Product Model.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {activeTab === "contents" && (
        <section className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex-1">
              <h2 className="text-lg font-semibold text-slate-900">Standard Contents</h2>
              <p className="text-sm text-slate-500">Daftar isi standar disimpan per model dan menjadi acuan semua Tool Box dengan model tersebut.</p>
              <label className={`${labelClass} mt-3 block max-w-xl`}>
                Select Product Model
                <select className={inputClass} value={selectedModelId} onChange={(event) => setSelectedModelId(event.target.value)}>
                  <option value="">Select model...</option>
                  {models.map((model) => <option key={model.id} value={model.id}>{model.brand} — {model.model_code} — {model.model_name}{!model.is_active ? " (Inactive)" : ""}</option>)}
                </select>
              </label>
            </div>
            {canManage && <button type="button" onClick={openNewItem} disabled={!selectedModelId} className={primaryButtonClass}><Plus className="h-4 w-4" /> Add Standard Item</button>}
          </div>

          {selectedModel && (
            <div className="rounded-lg border border-blue-100 bg-blue-50 p-3 text-sm text-blue-900">
              <strong>{selectedModel.brand} · {selectedModel.model_code}</strong> — {selectedModel.model_name}
              <span className="ml-2 text-blue-700">({activeModelItems.length} active standard items)</span>
            </div>
          )}

          {showItemForm && canManage && (
            <form onSubmit={saveModelItem} className="rounded-xl border border-blue-200 bg-white p-4 shadow-sm sm:p-5">
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-slate-900">{editingItem ? "Edit Standard Item" : "Add Standard Item"}</h3>
                  <p className="text-xs text-slate-500">Masukkan nama dan jumlah isi yang seharusnya ada di dalam satu Tool Box.</p>
                </div>
                <button type="button" onClick={() => setShowItemForm(false)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><X className="h-5 w-5" /></button>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                <label className={labelClass}>Item Name <span className="text-rose-600">*</span><input className={inputClass} value={itemDraft.item_name} onChange={(event) => setItemDraft((current) => ({ ...current, item_name: event.target.value }))} placeholder="Combination Spanner 10 mm" required /></label>
                <label className={labelClass}>Specification<input className={inputClass} value={itemDraft.specification} onChange={(event) => setItemDraft((current) => ({ ...current, specification: event.target.value }))} placeholder="Size / type / material" /></label>
                <label className={labelClass}>Part Number<input className={inputClass} value={itemDraft.part_number} onChange={(event) => setItemDraft((current) => ({ ...current, part_number: event.target.value }))} placeholder="Optional" /></label>
                <label className={labelClass}>Standard Quantity <span className="text-rose-600">*</span><input className={inputClass} type="number" min="1" step="1" value={itemDraft.standard_quantity} onChange={(event) => setItemDraft((current) => ({ ...current, standard_quantity: event.target.value }))} required /></label>
                <label className={labelClass}>Unit <span className="text-rose-600">*</span><input className={inputClass} value={itemDraft.unit} onChange={(event) => setItemDraft((current) => ({ ...current, unit: event.target.value }))} placeholder="pcs / set / pair" required /></label>
                <label className={labelClass}>Sort Order<input className={inputClass} type="number" min="0" step="1" value={itemDraft.sort_order} onChange={(event) => setItemDraft((current) => ({ ...current, sort_order: event.target.value }))} /></label>
                <label className={`${labelClass} md:col-span-2 lg:col-span-3`}>Notes<textarea className={inputClass} rows={2} value={itemDraft.notes} onChange={(event) => setItemDraft((current) => ({ ...current, notes: event.target.value }))} placeholder="Optional detail" /></label>
              </div>
              <div className="mt-4 flex justify-end gap-2">
                <button type="button" onClick={() => setShowItemForm(false)} className={secondaryButtonClass}>Cancel</button>
                <button type="submit" disabled={saving} className={primaryButtonClass}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} Save Standard Item</button>
              </div>
            </form>
          )}

          <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 p-4">
              <div>
                <h3 className="font-semibold text-slate-900">Model Contents List</h3>
                <p className="text-xs text-slate-500">Item nonaktif tetap disimpan untuk menjaga histori model.</p>
              </div>
              <span className="text-xs text-slate-500">{modelItems.length} total records</span>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-[900px] w-full text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr><th className="px-4 py-3 text-left">Item</th><th className="px-4 py-3 text-left">Specification</th><th className="px-4 py-3 text-left">Part Number</th><th className="px-4 py-3 text-center">Standard Qty</th><th className="px-4 py-3 text-center">Status</th><th className="px-4 py-3 text-right">Action</th></tr>
                </thead>
                <tbody>
                  {modelItems.map((item) => (
                    <tr key={item.id} className={`border-t border-slate-100 ${!item.is_active ? "bg-slate-50 text-slate-400" : "hover:bg-slate-50/70"}`}>
                      <td className="px-4 py-3"><p className="font-medium">{item.item_name}</p>{item.notes && <p className="mt-0.5 text-xs text-slate-500">{item.notes}</p>}</td>
                      <td className="px-4 py-3">{item.specification || "-"}</td>
                      <td className="px-4 py-3">{item.part_number || "-"}</td>
                      <td className="px-4 py-3 text-center font-semibold tabular-nums">{item.standard_quantity} {item.unit}</td>
                      <td className="px-4 py-3 text-center"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${item.is_active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{item.is_active ? "Active" : "Inactive"}</span></td>
                      <td className="px-4 py-3 text-right">
                        {canManage && <div className="inline-flex items-center gap-1">
                          <button type="button" onClick={() => openEditItem(item)} className="rounded-md px-2 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50">Edit</button>
                          <button type="button" onClick={() => void toggleItemActive(item)} disabled={saving} className="rounded-md px-2 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100">{item.is_active ? "Deactivate" : "Activate"}</button>
                        </div>}
                      </td>
                    </tr>
                  ))}
                  {modelItems.length === 0 && <tr><td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">Belum ada Standard Contents untuk model ini.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {!canManage && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          Mode baca saja. Registrasi aset, perubahan model, dan Standard Contents hanya dapat dilakukan oleh Admin atau Tool Keeper.
        </div>
      )}
    </div>
  );
}
