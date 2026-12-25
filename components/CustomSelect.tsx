import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, Check, Search, X } from './Icons.tsx';

export interface SelectOption {
  value: string;
  label: string;
  icon?: React.ReactNode;
  searchText?: string;
}

interface CustomSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: (SelectOption | string)[];
  placeholder?: string;
  className?: string;
  buttonClassName?: string;
  dropdownClassName?: string;
  disabled?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
  emptyText?: string;
}

export const CustomSelect: React.FC<CustomSelectProps> = ({
  value,
  onChange,
  options,
  placeholder = 'Select...',
  className = '',
  buttonClassName = '',
  dropdownClassName = '',
  disabled = false,
  searchable = false,
  searchPlaceholder,
  emptyText = 'No options available'
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const normalizedOptions: SelectOption[] = options.map(opt =>
    typeof opt === 'string' ? { value: opt, label: opt } : opt
  );

  const selectedOption = normalizedOptions.find(opt => opt.value === value);

  const filteredOptions = searchable && searchQuery.trim()
    ? normalizedOptions.filter(opt => {
        const q = searchQuery.trim().toLowerCase();
        return (
          opt.label.toLowerCase().includes(q) ||
          (opt.searchText ? opt.searchText.toLowerCase().includes(q) : false)
        );
      })
    : normalizedOptions;

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setSearchQuery('');
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
        setSearchQuery('');
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
      if (searchable) {
        requestAnimationFrame(() => inputRef.current?.focus());
      }
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, searchable]);

  return (
    <div ref={containerRef} className={`relative w-full ${isOpen ? 'z-50' : ''} ${className}`}>
      {searchable && isOpen ? (
        <div
          className={`w-full flex items-center justify-between p-3 rounded-lg border bg-surface border-primary ring-1 ring-primary/30 shadow-lg text-left font-medium transition-all duration-200 ${buttonClassName}`}
        >
          <Search size={16} className="text-secondary flex-shrink-0 mr-2" />
          <input
            ref={inputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={searchPlaceholder || placeholder}
            className="flex-1 min-w-0 bg-transparent text-white placeholder-secondary text-sm focus:outline-none"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
              className="text-secondary hover:text-white ml-2 flex-shrink-0 transition-colors"
            >
              <X size={16} />
            </button>
          ) : (
            <ChevronDown
              size={18}
              onClick={() => {
                setIsOpen(false);
                setSearchQuery('');
              }}
              className="text-primary rotate-180 transition-transform duration-200 flex-shrink-0 ml-2 cursor-pointer"
            />
          )}
        </div>
      ) : (
        <button
          type="button"
          disabled={disabled}
          onClick={() => setIsOpen(!isOpen)}
          className={`w-full flex items-center justify-between p-3 rounded-lg border bg-surface hover:bg-surface-highlight border-surface-highlight text-left font-medium transition-all duration-200 focus:outline-none focus:border-primary ${
            isOpen ? 'border-primary ring-1 ring-primary/30 shadow-lg' : ''
          } ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'} ${buttonClassName}`}
        >
          <span className={`truncate flex items-center gap-2 ${!selectedOption && placeholder ? 'text-secondary' : 'text-white'}`}>
            {selectedOption?.icon}
            {selectedOption ? selectedOption.label : placeholder}
          </span>
          <ChevronDown
            size={18}
            className={`text-secondary transition-transform duration-200 flex-shrink-0 ml-2 ${
              isOpen ? 'rotate-180 text-primary' : ''
            }`}
          />
        </button>
      )}

      {isOpen && (
        <div
          className={`absolute left-0 right-0 top-full mt-1.5 z-50 max-h-60 overflow-y-auto bg-surface-highlight border border-white/10 rounded-lg shadow-2xl backdrop-blur-md py-1 animate-appear no-scrollbar ${dropdownClassName}`}
        >
          {filteredOptions.length === 0 ? (
            <div className="px-4 py-2.5 text-xs text-secondary text-center">{emptyText}</div>
          ) : (
            filteredOptions.map(opt => {
              const isSelected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    onChange(opt.value);
                    setIsOpen(false);
                    setSearchQuery('');
                  }}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 text-sm text-left transition-colors duration-150 ${
                    isSelected
                      ? 'bg-primary/20 text-primary font-bold'
                      : 'text-white/90 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span className="truncate flex items-center gap-2">
                    {opt.icon}
                    {opt.label}
                  </span>
                  {isSelected && <Check size={16} className="text-primary ml-2 flex-shrink-0" />}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
