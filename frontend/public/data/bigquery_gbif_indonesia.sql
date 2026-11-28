-- Reproducible BigQuery Public Dataset Query for Indonesia Biodiversity Occurrences
-- Dataset: bigquery-public-data.gbif.occurrences (GBIF CC0 / CC-BY open snapshots)
-- Usage: Run in Google Cloud BigQuery Console or `bq query --use_legacy_sql=false`
-- Output aligns with bio.transbulent.id v2.0 Indonesia occurrence & bioregion schema.

WITH indonesia_clean AS (
  SELECT
    CAST(gbifid AS STRING) AS gbif_id,
    taxonkey AS gbif_usage_key,
    species AS scientific_name,
    kingdom,
    phylum,
    class AS class_name,
    `order` AS order_name,
    family,
    genus,
    decimallatitude AS lat,
    decimallongitude AS lon,
    eventdate AS event_date,
    year,
    stateprovince AS state_province,
    institutioncode AS institution_code,
    publishingcountry AS publishing_country,
    basisofrecord AS basis_of_record,
    CASE
      WHEN ARRAY_LENGTH(recordedby) > 0 THEN recordedby[OFFSET(0)]
      ELSE NULL
    END AS recorded_by,
    CONCAT('https://www.gbif.org/occurrence/', CAST(gbifid AS STRING)) AS occurrence_url,
    CASE
      WHEN decimallongitude < 118.2 THEN 'Sundaland'
      WHEN decimallongitude < 130.8 THEN 'Wallacea'
      ELSE 'Sahul'
    END AS bioregion
  FROM `bigquery-public-data.gbif.occurrences`
  WHERE countrycode = 'ID'
    AND occurrencestatus = 'PRESENT'
    AND species IS NOT NULL
    AND decimallatitude IS NOT NULL
    AND decimallongitude IS NOT NULL
    AND decimallatitude BETWEEN -11.2 AND 6.2
    AND decimallongitude BETWEEN 94.8 AND 141.2
    AND COALESCE(coordinateuncertaintyinmeters, 0) <= 50000
    AND kingdom IN ('Plantae', 'Animalia')
)
SELECT
  bioregion,
  kingdom,
  COUNT(*) AS total_occurrences,
  COUNT(DISTINCT scientific_name) AS distinct_species,
  COUNT(DISTINCT institution_code) AS distinct_institutions,
  MIN(year) AS earliest_year,
  MAX(year) AS latest_year
FROM indonesia_clean
GROUP BY bioregion, kingdom
ORDER BY bioregion, kingdom;
