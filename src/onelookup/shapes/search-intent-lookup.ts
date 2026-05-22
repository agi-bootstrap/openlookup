import type { ShapeBuilder } from "../types";
import type {
  SerpOrganicResult,
  SerpPeopleAlsoAsk,
} from "../vendor";

/** Post-swap 1Lookup request shape: `q` replaces `query`. */
type SearchIntentInput = { q?: string };

const NULL_ORGANIC: SerpOrganicResult = {
  title: null, link: null, snippet: null, position: null, date: null,
};
const NULL_PAA: SerpPeopleAlsoAsk = {
  question: null, snippet: null, title: null, link: null,
};

/**
 * search-intent-lookup 1Lookup-compatibility shape builder.
 *
 * Backed by a SERP vendor (1Lookup uses Serper.dev). With NullVendorAdapter
 * every field is null. The organic / peopleAlsoAsk / relatedSearches arrays are
 * emitted as one-element null skeletons so the parity check can descend into
 * `organic[].title` etc. — never fabricated data, every leaf null.
 */
export const searchIntentLookupShape: ShapeBuilder<SearchIntentInput> = async ({
  parsed,
  vendor,
}) => {
  const q = parsed.q ?? null;
  const v = q ? await vendor.serpSearch(q) : null;

  const organic =
    v?.organic && v.organic.length > 0 ? v.organic : [{ ...NULL_ORGANIC }];
  const peopleAlsoAsk =
    v?.peopleAlsoAsk && v.peopleAlsoAsk.length > 0
      ? v.peopleAlsoAsk
      : [{ ...NULL_PAA }];
  const relatedSearches =
    v?.relatedSearches && v.relatedSearches.length > 0
      ? v.relatedSearches
      : [{ query: null }];

  return {
    insights: {
      search_intent_result: {
        answerBox: v?.answerBox ?? null,
        knowledgeGraph: v?.knowledgeGraph ?? null,
        searchParameters: {
          q: v?.searchParameters?.q ?? q,
          engine: v?.searchParameters?.engine ?? null,
          num: v?.searchParameters?.num ?? null,
          type: v?.searchParameters?.type ?? null,
        },
        organic,
        peopleAlsoAsk,
        relatedSearches,
      },
    },
    classification: {
      hasAnswerBox: v?.answerBox != null,
      hasKnowledgeGraph: v?.knowledgeGraph != null,
      hasPeopleAlsoAsk: !!(v?.peopleAlsoAsk && v.peopleAlsoAsk.length > 0),
      hasRelatedSearches: !!(v?.relatedSearches && v.relatedSearches.length > 0),
      organicCount: v?.organic?.length ?? 0,
      query: q,
    },
    business_rules: {
      result_count: v?.organic?.length ?? 0,
    },
  };
};
