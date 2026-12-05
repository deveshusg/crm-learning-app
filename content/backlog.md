# Card backlog

The daily update writes 2 cards from the top of this list, then deletes those lines. Devesh or any assistant can add topics anywhere.

## Analytics
- Observation point selection and snapshot stacking
- Delinquency cycles and DPD calculation from payment strings
- Prepayment analysis and its effect on lifetime PD
- Collinearity of bureau variables and variable clustering
- Score cut-off strategy: swap-set analysis
- Override analysis (high-side and low-side)
- Characteristic analysis report (CAR) in monitoring

## Modelling
- Behavioural score refresh and score migration matrices
- Cox proportional hazards for lifetime PD
- Vasicek one-factor model and the Z-factor for PIT/TTC conversion
- Downturn LGD: identifying the downturn period
- LGD for unsecured retail: recovery curves
- CCF for credit cards: alternative estimators (CCF, LEQ, EADF)
- SHAP reason codes for adverse action
- Champion-challenger frameworks
- Rating philosophy and grade migration

## Validation
- Hosmer-Lemeshow test and its pitfalls
- Jeffreys test (ECB) worked example
- Bootstrapped Gini confidence intervals
- Benchmarking with bureau scores
- Model inventory and tiering

## Regulations
- IFRS 9 modification and derecognition of forborne loans
- IFRS 9 post-model adjustments (overlays): governance
- Basel CCF changes under Basel 3.1 (unconditionally cancellable commitments)
- Basel 3.1 real estate: LTV buckets and income-producing real estate
- RBI scale-based regulation for NBFCs
- RBI prudential framework for resolution of stressed assets (7 June 2019 circular)
- ECB TRIM and IRB model guidance
- Fed SR 11-7 model risk guidance
- CECL vs IFRS 9 in detail

## Coding
- DuckDB window functions: LAG, LEAD, ROW_NUMBER for loan-month data
- DuckDB PIVOT for transition matrices
- pandas merge_asof for macro joins
- scikit-learn Pipelines and ColumnTransformer
- optbinning for monotonic binning
- statsmodels discrete-time hazard model
- matplotlib: vintage curve with censoring
- Jupyter: running notebooks headless with nbconvert / papermill
- Git basics for notebooks: branches, .gitignore for data, nbstripout
- Virtual environments and requirements.txt
