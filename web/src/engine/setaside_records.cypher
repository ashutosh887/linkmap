MATCH (target:Company {number: $number})
MATCH (party)-[listing:LISTED_AS]->(:Sanctioned)
WHERE (coalesce(listing.exact_id, false) OR (NOT coalesce(listing.country_conflict, false) AND listing.candidates = 1 AND (NOT listing.alias_only OR listing.match_strength = 'dob_match') AND NOT coalesce(listing.name_lead, false) AND size(split(listing.normalised_name, ' ')) >= 2))
MATCH chain = (party)-[:OWNS*1..6]->(target)
UNWIND relationships(chain) AS stake
WITH DISTINCT stake
WITH startNode(stake) AS owner, endNode(stake) AS owned, stake
RETURN 'ownership' AS kind, coalesce(owner.key, owner.number) AS from_id, coalesce(owner.name, owner.number) AS from_name, labels(owner)[0] AS from_kind,
       owned.number AS to_id, coalesce(owned.name, owned.number) AS to_name, stake.shares_lo AS shares_lo, stake.shares_hi AS shares_hi, stake.notified_on AS notified_on,
       null AS programs, null AS match_strength
UNION ALL
MATCH (target:Company {number: $number})
MATCH (party)-[listing:LISTED_AS]->(entry:Sanctioned)
WHERE (coalesce(listing.exact_id, false) OR (NOT coalesce(listing.country_conflict, false) AND listing.candidates = 1 AND (NOT listing.alias_only OR listing.match_strength = 'dob_match') AND NOT coalesce(listing.name_lead, false) AND size(split(listing.normalised_name, ' ')) >= 2))
  AND EXISTS { MATCH (party)-[:OWNS*1..6]->(target) }
RETURN 'listing' AS kind, coalesce(party.key, party.number) AS from_id, coalesce(party.name, party.number) AS from_name, labels(party)[0] AS from_kind,
       entry.sdn_id AS to_id, entry.name AS to_name, null AS shares_lo, null AS shares_hi, null AS notified_on,
       entry.programs AS programs, listing.match_strength AS match_strength
