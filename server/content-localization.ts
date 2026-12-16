import { z } from 'zod'
import { defaultSiteContent } from './content-defaults'
import { starterLocales } from './content-locales'

export const contentLocaleSchema = z.enum(['en', 'am', 'zh'])
export type ContentLocale = z.infer<typeof contentLocaleSchema>

type JsonObject = Record<string, unknown>

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const idOf = (value: unknown): string | null =>
  isObject(value) && typeof value.id === 'string' && value.id.trim() ? value.id.trim() : null

/**
 * Merge translated fields while retaining English values for fields not yet translated.
 *
 * The English (base) list is the single source of truth for WHICH items exist:
 * a translation can supply text for an item but can never add or resurrect one.
 * Before this rule, the built-in sample translations (five Amharic/Chinese
 * vacancies, etc.) were appended whenever the English list was shorter, so
 * vacancies deleted in the CMS kept reappearing on the translated site.
 *
 * Items are paired by `id` when both sides have one. Otherwise they pair by
 * position. Saved CMS translations (`trustIndex: true`) may pair by position
 * even when the id differs, so an id the editor retyped still lines up. The
 * built-in starter text (`trustIndex: false`) never pairs an item that has an
 * id by position: it is sample text for the original default items and must
 * not overwrite a vacancy or service the team wrote themselves.
 */
export function mergeLocalizedContent(base: unknown, translation: unknown, trustIndex = true): unknown {
  if (Array.isArray(base) && Array.isArray(translation)) {
    const baseIds = new Set(base.map(idOf).filter((id): id is string => id !== null))
    return base.map((item, index) => {
      const id = idOf(item)
      let match: unknown = id ? translation.find((candidate) => idOf(candidate) === id) : undefined
      if (match === undefined) {
        const candidate = translation[index]
        const candidateId = idOf(candidate)
        const foreign = candidateId !== null && !baseIds.has(candidateId)
        // Saved CMS text may pair by position (even if the editor retyped the id).
        // Starter text pairs by position only for items that carry no id at all.
        if (trustIndex ? candidateId === null || foreign : candidateId === null && id === null) match = candidate
      }
      return mergeLocalizedContent(item, match, trustIndex)
    })
  }
  if (isObject(base) && isObject(translation)) {
    const result: JsonObject = { ...base }
    for (const [key, value] of Object.entries(translation)) {
      result[key] = key in result ? mergeLocalizedContent(result[key], value, trustIndex) : value
    }
    return result
  }
  return translation === undefined || translation === null ? base : translation
}

export function splitStoredContent(value: unknown) {
  if (!isObject(value)) return { base: {}, locales: {} as Partial<Record<'am' | 'zh', JsonObject>> }
  const { _locales, ...base } = value
  const locales: Partial<Record<'am' | 'zh', JsonObject>> = {}
  if (isObject(_locales)) {
    if (isObject(_locales.am)) locales.am = _locales.am
    if (isObject(_locales.zh)) locales.zh = _locales.zh
  }
  return { base, locales }
}

export function localizedContent(value: unknown, locale: ContentLocale) {
  const { base, locales } = splitStoredContent(value)
  if (locale === 'en') return base
  // The starter text has no ids, so first attach it to the shipped default
  // items (which have them). It then pairs with the live content by id only and
  // can never overwrite an item the team wrote themselves.
  const starterById = mergeLocalizedContent(defaultSiteContent, starterLocales[locale], true)
  const starter = mergeLocalizedContent(base, starterById, false)
  return mergeLocalizedContent(starter, locales[locale] || {}, true)
}

export function storedContent(base: JsonObject, locales: Partial<Record<'am' | 'zh', JsonObject>>) {
  return { ...base, _locales: locales }
}
