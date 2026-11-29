import React, { useState } from 'react';
import { X, Check } from 'lucide-react';
import { useCart } from '../context/CartContext';

export default function CustomizerModal({ item, onClose }) {
  const { addToCart } = useCart();
  const [selectedOptions, setSelectedOptions] = useState({});

  if (!item) return null;

  const customizationSections = item.customization_options || [];

  const handleSingleSelect = (sectionName, option) => {
    setSelectedOptions(prev => ({
      ...prev,
      [sectionName]: option
    }));
  };

  const handleMultipleToggle = (sectionName, option) => {
    const currentList = Array.isArray(selectedOptions[sectionName]) ? selectedOptions[sectionName] : [];
    const exists = currentList.some(o => o.label === option.label);
    let updated;
    if (exists) {
      updated = currentList.filter(o => o.label !== option.label);
    } else {
      updated = [...currentList, option];
    }
    setSelectedOptions(prev => ({
      ...prev,
      [sectionName]: updated
    }));
  };

  // Calculate dynamic total
  let extraPrice = 0;
  Object.values(selectedOptions).forEach(val => {
    if (Array.isArray(val)) {
      val.forEach(o => { extraPrice += (o.price || 0); });
    } else if (val && val.price) {
      extraPrice += val.price;
    }
  });

  const finalItemPrice = item.price + extraPrice;

  const handleConfirm = () => {
    addToCart(item, 1, selectedOptions);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl max-w-lg w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="p-5 border-b border-gray-100 flex items-start justify-between">
          <div className="pr-4">
            <span 
              className={`w-3.5 h-3.5 border-2 rounded-sm inline-flex items-center justify-center mb-1.5 ${
                item.is_veg ? 'border-emerald-600' : 'border-red-600'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${item.is_veg ? 'bg-emerald-600' : 'bg-red-600'}`}></span>
            </span>
            <h2 className="font-extrabold text-gray-900 text-lg leading-snug">
              {item.name}
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">Base price: ₹{item.price}</p>
          </div>

          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-600 flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Options list scrollable */}
        <div className="p-5 space-y-6 overflow-y-auto flex-1">
          {customizationSections.map((sec, idx) => (
            <div key={idx} className="border-b border-gray-100 pb-5 last:border-0 last:pb-0">
              <div className="flex items-center justify-between mb-3">
                <h4 className="font-bold text-gray-800 text-sm">{sec.name}</h4>
                <span className="text-[10px] uppercase font-bold text-gray-400 bg-gray-100 px-2 py-0.5 rounded">
                  {sec.type === 'single' ? (sec.required ? 'Choose 1 (Required)' : 'Choose 1 (Optional)') : 'Select Multiple'}
                </span>
              </div>

              <div className="space-y-2">
                {sec.options.map((opt, oIdx) => {
                  const isSingle = sec.type === 'single';
                  const isSelected = isSingle 
                    ? selectedOptions[sec.name]?.label === opt.label
                    : Array.isArray(selectedOptions[sec.name]) && selectedOptions[sec.name].some(o => o.label === opt.label);

                  return (
                    <label
                      key={oIdx}
                      onClick={() => isSingle ? handleSingleSelect(sec.name, opt) : handleMultipleToggle(sec.name, opt)}
                      className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition-all ${
                        isSelected 
                          ? 'border-snakky-500 bg-snakky-50/50 shadow-sm'
                          : 'border-gray-200 hover:border-gray-300 bg-white'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className={`w-4 h-4 rounded-${isSingle ? 'full' : 'md'} border flex items-center justify-center ${
                          isSelected ? 'border-snakky-500 bg-snakky-500 text-white' : 'border-gray-300'
                        }`}>
                          {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                        </div>
                        <span className={`text-xs font-semibold ${isSelected ? 'text-gray-900 font-bold' : 'text-gray-700'}`}>
                          {opt.label}
                        </span>
                      </div>

                      <span className="text-xs font-bold text-gray-800">
                        {opt.price > 0 ? `+₹${opt.price}` : 'Free'}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Footer with total & Add button */}
        <div className="p-4 bg-gray-50 border-t border-gray-100 flex items-center justify-between">
          <div>
            <span className="text-xs text-gray-400 block font-medium">Total Item Price</span>
            <span className="text-xl font-extrabold text-gray-900">₹{finalItemPrice}</span>
          </div>

          <button
            onClick={handleConfirm}
            className="px-8 py-3 rounded-2xl bg-gradient-to-r from-snakky-600 to-snakky-500 hover:from-snakky-700 hover:to-snakky-600 text-white font-extrabold text-sm shadow-lg shadow-snakky-500/25 transition-all"
          >
            Add Item to Cart
          </button>
        </div>

      </div>
    </div>
  );
}
