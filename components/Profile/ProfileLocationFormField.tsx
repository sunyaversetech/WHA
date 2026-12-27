"use client";

import * as React from "react";
import { MapPin, Loader2, X, Navigation } from "lucide-react";
import debounce from "lodash.debounce";
import { useFormContext } from "react-hook-form";
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface LocationResult {
  display_name: string;
  place_id: number;
  lat: string;
  lon: string;
}

export function ProfileLocationFormField() {
  const { control, setValue } = useFormContext();

  const [loading, setLoading] = React.useState(false);
  const [isLocating, setIsLocating] = React.useState(false);
  const [results, setResults] = React.useState<LocationResult[]>([]);
  const [showDropdown, setShowDropdown] = React.useState(false);
  const dropdownRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setShowDropdown(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const fetchLocations = React.useMemo(
    () =>
      debounce(async (query: string) => {
        if (query.length < 3) {
          setResults([]);
          setShowDropdown(false);
          return;
        }
        setLoading(true);
        try {
          const response = await fetch(
            `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=6`,
          );
          const data = await response.json();
          setResults(data);
          setShowDropdown(true);
        } catch (error) {
          console.error("Search Error:", error);
        } finally {
          setLoading(false);
        }
      }, 500),
    [],
  );

  // Cleanup debounce on unmount
  React.useEffect(() => {
    return () => fetchLocations.cancel();
  }, [fetchLocations]);

  const handleSelectLocation = (result: LocationResult) => {
    setValue("location", result.display_name, { shouldDirty: true });
    setValue("latitude", parseFloat(result.lat));
    setValue("longitude", parseFloat(result.lon));
    setShowDropdown(false);
  };

  const handleGetCurrentLocation = () => {
    if (!navigator.geolocation) return;
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude, longitude } = pos.coords;
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}`,
          );
          const data = await res.json();
          if (data.display_name) {
            setValue("location", data.display_name, { shouldDirty: true });
            setValue("latitude", latitude);
            setValue("longitude", longitude);
          }
        } catch (error) {
          console.error("Reverse Geocode Error:", error);
        } finally {
          setIsLocating(false);
        }
      },
      () => setIsLocating(false),
    );
  };

  return (
    <FormField
      control={control}
      name="location"
      render={({ field }) => (
        <FormItem className="w-full">
          <div className="flex items-center justify-between gap-2 mb-1">
            <FormLabel className="text-sm font-bold text-wha-navy">
              Home address
            </FormLabel>
            <Button
              type="button"
              variant="ghost"
              className="h-8 text-xs font-semibold gap-1 px-2 rounded-full text-wha-blue-dark hover:text-wha-blue-dark hover:bg-wha-ice-2"
              onClick={handleGetCurrentLocation}
              disabled={isLocating}>
              {isLocating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Use current location
            </Button>
          </div>

          <div className="relative" ref={dropdownRef}>
            <FormControl>
              <div className="relative">
                <Input
                  {...field}
                  placeholder="Start typing your address"
                  autoComplete="street-address"
                  className="h-[52px] rounded-2xl border-[1.5px] border-wha-line bg-white pl-4 pr-10 text-[15px] text-wha-navy shadow-none focus-visible:border-wha-blue focus-visible:ring-wha-blue/30"
                  onChange={(e) => {
                    field.onChange(e.target.value);
                    fetchLocations(e.target.value);
                  }}
                  onFocus={() => {
                    if (results.length > 0) setShowDropdown(true);
                  }}
                />
                {field.value && (
                  <button
                    type="button"
                    aria-label="Clear address"
                    onClick={() => {
                      setValue("location", "");
                      setValue("latitude", null);
                      setValue("longitude", null);
                      setResults([]);
                    }}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-wha-muted hover:text-wha-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue">
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            </FormControl>

            {showDropdown && (
              <div className="absolute top-full left-0 right-0 z-[100] mt-1 max-h-[240px] overflow-y-auto rounded-2xl border border-wha-line bg-white shadow-[0_20px_50px_rgba(5,30,58,0.16)]">
                {loading ? (
                  <div className="flex items-center justify-center p-6">
                    <Loader2 className="h-5 w-5 animate-spin text-wha-blue" aria-label="Searching" />
                  </div>
                ) : results.length === 0 ? (
                  <div className="p-4 text-sm text-center text-muted-foreground">
                    No results found.
                  </div>
                ) : (
                  <div className="p-1">
                    {results.map((result) => (
                      <button
                        key={result.place_id}
                        type="button"
                        onClick={() => handleSelectLocation(result)}
                        className="w-full flex items-start gap-3 rounded-xl px-3 py-2 text-sm text-left text-wha-navy hover:bg-wha-ice-2 focus-visible:bg-wha-ice-2 focus-visible:outline-none transition-colors group">
                        <MapPin className="h-4 w-4 mt-0.5 shrink-0 text-wha-muted group-hover:text-wha-blue" aria-hidden="true" />
                        <span className="line-clamp-2">
                          {result.display_name}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}
