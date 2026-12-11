package ca.bc.gov.nrs.wfnews.persistence.v1.dao;

import java.io.Serializable;
import java.util.List;

import ca.bc.gov.nrs.common.persistence.dao.DaoException;
import ca.bc.gov.nrs.wfnews.persistence.v1.dto.AppVersionPolicyDto;

public interface AppVersionPolicyDao extends Serializable {
	List<AppVersionPolicyDto> selectAll() throws DaoException;
	AppVersionPolicyDto fetch(String platform) throws DaoException;
	void insert(AppVersionPolicyDto dto) throws DaoException;
	void update(AppVersionPolicyDto dto) throws DaoException;
}
